import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync, lstatSync, realpathSync, mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, resolve, join, relative, isAbsolute, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const directory = dirname(fileURLToPath(import.meta.url));
const sha = value => /^[a-f0-9]{40}$/.test(value || '');
const deploymentId = value => /^dpl_[A-Za-z0-9]+$/.test(value || '');
const clean = value => String(value ?? '').replace(/[\x00-\x1f\x7f]/g, ' ');
const gitEnv = { ...process.env, GIT_OPTIONAL_LOCKS: '0' };

function git(repo, args, optional = false) {
  try { return execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8', env: gitEnv, timeout: 20000, maxBuffer: 8 * 1024 * 1024, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }); }
  catch (error) { if (optional) return null; throw Error(`Git: ${clean(args.join(' '))}: ${clean(error.stderr || error.message)}`); }
}

export function parseStatus(output) {
  const parts = output.split('\0'), entries = [];
  for (let index = 0; index < parts.length; index++) {
    if (!parts[index]) continue;
    const status = parts[index].slice(0, 2), path = parts[index].slice(3);
    const entry = { status, path };
    if (/[RC]/.test(status)) entry.originalPath = parts[++index];
    entries.push(entry);
  }
  return entries;
}

export function worktreeState(repo) {
  const changes = parseStatus(git(repo, ['status', '--porcelain=v1', '-z', '--untracked-files=all']));
  for (const change of changes) {
    const path = resolve(repo, change.path), outside = relative(repo, path);
    if (outside.startsWith('..' + sep) || isAbsolute(outside)) { change.fingerprint = 'outside-root-skipped'; continue; }
    try {
      const stat = lstatSync(path);
      change.bytes = stat.size;
      if (stat.isFile() && stat.size <= 25 * 1024 * 1024) change.sha256 = createHash('sha256').update(readFileSync(path)).digest('hex');
      else change.fingerprint = stat.isSymbolicLink() ? 'symlink-not-followed' : 'non-file-or-large';
    } catch { change.fingerprint = 'absent-or-unreadable'; }
  }
  return { head: git(repo, ['rev-parse', 'HEAD']).trim(), changes, indexEntries: git(repo, ['ls-files', '--stage', '-z']) };
}

function comparison(repo, commit, main) {
  if (git(repo, ['cat-file', '-e', `${main}^{commit}`], true) === null) return { known: false };
  const counts = git(repo, ['rev-list', '--left-right', '--count', `${main}...${commit}`]).trim().split(/\s+/).map(Number);
  return { known: true, behind: counts[0], ahead: counts[1], sameCommit: commit === main,
    sameTree: git(repo, ['rev-parse', `${commit}^{tree}`]).trim() === git(repo, ['rev-parse', `${main}^{tree}`]).trim(),
    diffSummary: git(repo, ['diff', '--no-ext-diff', '--shortstat', main, commit]).trim() };
}

function projectApi(config, repo, endpoint) {
  if (!/^\/(?:v9\/projects\/prj_[A-Za-z0-9]+|v13\/deployments\/dpl_[A-Za-z0-9]+)$/.test(endpoint)) throw Error('Endpoint de leitura Vercel inválido.');
  const args = ['--yes', `vercel@${config.vercelCliVersion}`, 'api', endpoint, '-q', `teamId=${config.vercelTeamId}`];
  if (!args.every(arg => /^[A-Za-z0-9_@=./-]+$/.test(arg))) throw Error('Argumentos Vercel inválidos.');
  const options = { cwd: repo, encoding: 'utf8', timeout: 90000, maxBuffer: 8 * 1024 * 1024, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] };
  try {
    const output = process.platform === 'win32'
      ? execFileSync(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', ['npx', ...args].join(' ')], options)
      : execFileSync('npx', args, options);
    return JSON.parse(output.replace(/^\uFEFF/, ''));
  } catch (error) { throw Error(`Não foi possível consultar a Vercel: ${clean(error.stderr || error.message).slice(0, 500)}`); }
}

async function get(url) {
  const response = await fetch(url, { cache: 'no-store', redirect: 'follow', signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw Error(`HTTP ${response.status}: ${url}`);
  const text = await response.text();
  if (text.length > 10 * 1024 * 1024) throw Error('Resposta demasiado grande.');
  return { text, finalUrl: response.url, status: response.status, cacheControl: response.headers.get('cache-control') };
}

async function domainState(origin) {
  const base = new URL(origin);
  if (base.protocol !== 'https:' || base.username || base.password) throw Error('Domínio deve usar HTTPS sem credenciais.');
  const marker = await get(new URL(`/admin-build.json?sync=${Date.now()}`, base));
  const id = JSON.parse(marker.text).version;
  if (!deploymentId(id)) throw Error('O domínio não expõe um identificador de deployment reconhecido.');
  const home = await get(new URL(`/?sync=${Date.now()}`, base));
  const entry = home.text.match(/(?:src|href)="(\/assets\/loja-[^" ]+\.js)"/)?.[1];
  const runtime = home.text.match(/(?:src|href)="(\/assets\/pwaClient-[^" ]+\.js)"/)?.[1];
  const assets = [];
  for (const path of [...new Set([entry, runtime].filter(Boolean))]) {
    const resource = await get(new URL(path, home.finalUrl));
    assets.push({ path, sha256: createHash('sha256').update(resource.text).digest('hex'), deploymentIds: [...new Set(resource.text.match(/dpl_[A-Za-z0-9]+/g) || [])] });
  }
  return { origin, finalHomeUrl: home.finalUrl, markerUrl: marker.finalUrl, deploymentId: id, markerCacheControl: marker.cacheControl,
    bundleDeploymentIds: [...new Set(assets.flatMap(asset => asset.deploymentIds))], assets };
}

export function evaluateChain({ main, production, domains, expected }) {
  const issues = [];
  if (!sha(main)) issues.push({ level: 'incomplete', code: 'GITHUB_UNKNOWN', message: 'Não foi possível confirmar a main do GitHub.' });
  if (!production?.id || !sha(production?.commit)) issues.push({ level: 'incomplete', code: 'VERCEL_UNKNOWN', message: 'Commit de produção não verificável.' });
  else {
    if (production.state !== 'READY') issues.push({ level: 'warning', code: 'PRODUCTION_NOT_READY', message: `Produção: ${production.state}.` });
    if (main && production.commit !== main) issues.push({ level: 'warning', code: 'GITHUB_VERCEL_DIFFER', message: 'A main do GitHub e o commit em produção são diferentes.' });
    if (!production.automaticGitSource) issues.push({ level: 'warning', code: 'MANUAL_SOURCE', message: 'A origem não está identificada como deployment automático GitHub; os metadados não provam que uma publicação CLI usou uma pasta limpa.' });
  }
  if (!domains.length) issues.push({ level: 'incomplete', code: 'DOMAINS_UNKNOWN', message: 'Domínio não verificado.' });
  for (const domain of domains) {
    if (domain.error) { issues.push({ level: 'incomplete', code: 'DOMAIN_UNKNOWN', message: `${domain.origin}: ${domain.error}` }); continue; }
    if (production && domain.deploymentId !== production.id) issues.push({ level: 'warning', code: 'DOMAIN_DEPLOYMENT_DIFFER', message: `${domain.origin} serve outro deployment.` });
    if (!domain.bundleDeploymentIds.length) issues.push({ level: 'incomplete', code: 'BUNDLE_UNVERIFIED', message: `${domain.origin}: versão do bundle não confirmada; não assumir sincronização só pelo ficheiro de versão.` });
    else if (domain.bundleDeploymentIds.some(id => id !== domain.deploymentId)) issues.push({ level: 'warning', code: 'HTML_BUNDLE_DIFFER', message: `${domain.origin}: o bundle carregado e o ficheiro de versão divergem.` });
  }
  if (expected && (main !== expected || production?.commit !== expected || domains.some(domain => domain.commit !== expected))) issues.push({ level: 'warning', code: 'EXPECTED_COMMIT_DIFFER', message: 'O commit esperado não coincide com toda a cadeia GitHub → Vercel → domínio.' });
  return issues;
}

export async function inspect(config, { repo = config.primaryRepo || resolve(directory, '..'), phase = 'before', expected } = {}) {
  const root = git(repo, ['rev-parse', '--show-toplevel']).trim();
  if (expected && !sha(expected)) throw Error('Commit esperado deve ser o SHA completo de 40 caracteres, após o merge/squash.');
  if (!/^prj_[A-Za-z0-9]+$/.test(config.vercelProjectId) || !/^team_[A-Za-z0-9]+$/.test(config.vercelTeamId) || !/^\d+\.\d+\.\d+$/.test(config.vercelCliVersion)) throw Error('Configuração Vercel inválida.');
  const report = { at: new Date().toISOString(), phase, inspectedRepo: realpathSync(root), expectedCommit: expected || null, issues: [], readOnly: true };
  let main;
  const originUrl = git(root, ['remote', 'get-url', config.remote], true)?.trim() || '';
  let actualRepository = '';
  try {
    if (/^https?:/.test(originUrl)) { const url = new URL(originUrl); if (url.hostname === 'github.com') actualRepository = url.pathname.replace(/^\//, '').replace(/\.git$/, ''); }
    else actualRepository = originUrl.match(/^(?:git@)?github\.com:([^?#]+?)(?:\.git)?$/)?.[1] || '';
  } catch { /* Do not print URLs that may contain credentials. */ }
  if (actualRepository.toLowerCase() !== config.repository.toLowerCase()) report.issues.push({ level: 'warning', code: 'ORIGIN_REPOSITORY_DIFFER', message: 'A origem Git desta pasta n\u00e3o coincide com o reposit\u00f3rio esperado.' });
  try {
    const remote = git(root, ['ls-remote', config.remote, `refs/heads/${config.branch}`]).trim().split(/\s+/)[0];
    if (!sha(remote)) throw Error('SHA remoto inválido.');
    main = remote;
    report.github = { repository: actualRepository || config.repository, branch: config.branch, commit: main };
  } catch (error) { report.github = { error: error.message }; }
  const starts = new Map();
  report.worktrees = git(root, ['worktree', 'list', '--porcelain']).trim().split(/\r?\n\r?\n/).map((block, worktreeIndex) => {
    const values = Object.fromEntries(block.split(/\r?\n/).map(line => { const index = line.indexOf(' '); return index < 0 ? [line, true] : [line.slice(0, index), line.slice(index + 1)]; }));
    const item = { primary: worktreeIndex === 0, path: values.worktree, branch: values.branch?.replace('refs/heads/', '') || '(detached)', commit: values.HEAD, locked: values.locked || false, prunable: values.prunable || false };
    try {
      const state = worktreeState(item.path); starts.set(item.path, state);
      item.changes = state.changes; item.clean = !state.changes.length;
      item.vsMain = main ? comparison(root, item.commit, main) : { known: false };
      if (!item.clean) report.issues.push({ level: item.primary ? 'warning' : 'notice', code: 'LOCAL_CHANGES', message: `${item.path}: ${state.changes.length} alteração(ões) por guardar. Preservar antes de sincronizar.` });
      if (!item.vsMain.known) report.issues.push({ level: 'incomplete', code: 'MAIN_OBJECT_MISSING', message: `${item.path}: comparação local incompleta. Pode ser necessário um git fetch explícito; este verificador não o executa.` });
      else if (!item.vsMain.sameTree) report.issues.push({ level: item.primary || (phase === 'before' && resolve(item.path) === resolve(root) && item.vsMain.behind > 0) ? 'warning' : 'notice', code: 'WORKTREE_DIFFER', message: `${item.path}: conteúdo diferente da main (${item.vsMain.behind} atrás / ${item.vsMain.ahead} à frente).` });
      else if (!item.vsMain.sameCommit) report.issues.push({ level: 'notice', code: 'SAME_TREE_DIFFERENT_HISTORY', message: `${item.path}: conteúdo igual à main, mas commit/histórico diferente (por exemplo squash).` });
    } catch (error) { item.error = error.message; report.issues.push({ level: 'incomplete', code: 'WORKTREE_UNREADABLE', message: `${item.path}: ${error.message}` }); }
    return item;
  });
  if (report.worktrees[0]?.branch !== config.branch) report.issues.push({ level: 'warning', code: 'PRIMARY_BRANCH_DIFFER', message: 'A pasta principal não está na branch main; rever antes de sincronizar.' });
  report.branches = git(root, ['for-each-ref', '--format=%(refname:short)\t%(objectname)\t%(upstream:short)', 'refs/heads']).trim().split(/\r?\n/).filter(Boolean).map(line => {
    const [branch, commit, upstream] = line.split('\t');
    return { branch, commit, upstream: upstream || null, vsMain: main ? comparison(root, commit, main) : { known: false } };
  });
  report.remoteBranches = git(root, ['ls-remote', '--heads', config.remote], true)?.trim().split(/\r?\n/).filter(Boolean).map(line => { const [commit, ref] = line.split(/\s+/); return { branch: ref.replace('refs/heads/', ''), commit }; }) || [];
  for (const local of report.branches) {
    const upstreamName = local.upstream?.startsWith(config.remote + '/') ? local.upstream.slice(config.remote.length + 1) : null;
    const remote = report.remoteBranches.find(branch => branch.branch === upstreamName);
    local.remoteCommit = remote?.commit || null;
    local.matchesUpstream = remote ? local.commit === remote.commit : null;
  }
  const mainConfig = main ? git(root, ['show', `${main}:vercel.json`], true) : null;
  report.repositoryDeploymentRules = mainConfig ? JSON.parse(mainConfig).git || { deploymentEnabled: 'default (no override in main)' } : null;
  report.branchDeploymentRules = [];
  for (const branch of report.branches) {
    try { const file = git(root, ['show', `${branch.commit}:vercel.json`], true); const rules = file && JSON.parse(file).git; if (rules) report.branchDeploymentRules.push({ branch: branch.branch, rules }); } catch { /* Optional configuration. */ }
  }
  report.githubWorkflows = main ? git(root, ['ls-tree', '-r', '--name-only', main, '--', '.github/workflows'], true)?.trim().split(/\r?\n/).filter(Boolean) : [];
  report.hooksPath = git(root, ['config', '--get', 'core.hooksPath'], true)?.trim() || '(default; unchanged)';
  try {
    const project = projectApi(config, root, `/v9/projects/${config.vercelProjectId}`);
    const target = project.targets?.production;
    if (!deploymentId(target?.id)) throw Error('Projeto sem target de produção válido.');
    const detail = projectApi(config, root, `/v13/deployments/${target.id}`);
    const commit = detail.gitSource?.sha || detail.meta?.githubCommitSha || target.meta?.githubCommitSha;
    report.production = { id: target.id, commit, state: detail.readyState, url: detail.url,
      branch: detail.gitSource?.ref || detail.meta?.githubCommitRef, source: detail.source || null,
      automaticGitSource: detail.gitSource?.type === 'github' || detail.meta?.githubDeployment === '1' };
    report.automaticDeployment = { provider: project.link?.type, repository: `${project.link?.org}/${project.link?.repo}`,
      productionBranch: project.link?.productionBranch, createDeployments: project.gitProviderOptions?.createDeployments,
      autoAssignCustomDomains: project.autoAssignCustomDomains, deployHooks: (project.link?.deployHooks || []).map(hook => ({ name: hook.name, ref: hook.ref })),
      framework: project.framework, buildCommandOverride: project.buildCommand, outputDirectoryOverride: project.outputDirectory,
      rootDirectory: project.rootDirectory, ignoredBuildStep: project.commandForIgnoringBuildStep || null };
    if (report.automaticDeployment.repository !== config.repository || report.automaticDeployment.productionBranch !== config.branch) report.issues.push({ level: 'warning', code: 'PROJECT_LINK_DIFFER', message: 'A ligação Git/branch de produção da Vercel difere da configuração esperada.' });
  } catch (error) { report.productionError = error.message; }
  report.domains = await Promise.all(config.domains.map(async origin => {
    try {
      const state = await domainState(origin);
      if (state.deploymentId === report.production?.id) state.commit = report.production.commit;
      else {
        const detail = projectApi(config, root, `/v13/deployments/${state.deploymentId}`);
        state.commit = detail.gitSource?.sha || detail.meta?.githubCommitSha || null;
      }
      return state;
    } catch (error) { return { origin, error: error.message }; }
  }));
  report.issues.push(...evaluateChain({ main, production: report.production, domains: report.domains, expected: expected || (phase === 'after' ? main : null) }));
  report.localStatePreserved = true;
  for (const [path, start] of starts) {
    if (JSON.stringify(start) !== JSON.stringify(worktreeState(path))) { report.localStatePreserved = false; report.issues.push({ level: 'warning', code: 'LOCAL_STATE_CHANGED_DURING_CHECK', message: `${path}: o estado mudou durante a leitura; repetir a verificação. Nenhuma correção foi aplicada pelo verificador.` }); }
  }
  report.exitCode = report.issues.some(issue => issue.level === 'incomplete') ? 2 : report.issues.some(issue => issue.level === 'warning') ? 1 : 0;
  return report;
}

function printReport(report, path) {
  console.log(`\nALL-SHOP — VERIFICAÇÃO ${report.phase === 'after' ? 'APÓS PUBLICAÇÃO' : 'ANTES DO TRABALHO'}`);
  console.log(`GitHub main: ${report.github.commit || 'NÃO CONFIRMADO'}`);
  console.log(`Vercel:      ${report.production?.commit || 'NÃO CONFIRMADO'} (${report.production?.id || 'desconhecido'})`);
  for (const domain of report.domains) console.log(`${domain.origin}: ${domain.commit || 'NÃO CONFIRMADO'} | ${domain.deploymentId || domain.error}`);
  console.log('\nWORKTREES (nenhuma alterada):');
  for (const tree of report.worktrees) {
    console.log(`- ${tree.path}\n  ${tree.branch} @ ${tree.commit}; ${tree.clean ? 'limpa' : `${tree.changes?.length || '?'} alteração(ões)`}; ${tree.vsMain?.sameTree ? 'conteúdo igual à main' : `${tree.vsMain?.behind ?? '?'} atrás / ${tree.vsMain?.ahead ?? '?'} à frente`}`);
    for (const change of tree.changes || []) console.log(`  ${change.status} ${clean(change.path)}`);
  }
  console.log('\nBRANCHES LOCAIS (diferen\u00e7as de desenvolvimento s\u00e3o permitidas):');
  for (const branch of report.branches) console.log(`- ${branch.branch} @ ${branch.commit}: ${branch.vsMain.behind ?? '?'} atr\u00e1s / ${branch.vsMain.ahead ?? '?'} \u00e0 frente da main; upstream ${branch.matchesUpstream === null ? 'n\u00e3o configurado/verificado' : branch.matchesUpstream ? 'alinhado' : 'diferente'}`);
  console.log('\nPUBLICAÇÃO AUTOMÁTICA ATUAL (não alterada):');
  console.log(JSON.stringify({ project: report.automaticDeployment, main: report.repositoryDeploymentRules, branchOverrides: report.branchDeploymentRules }, null, 2));
  console.log('\nAVISOS:');
  if (!report.issues.length) console.log('OK — sem diferenças detetadas.');
  for (const issue of report.issues) console.log(`${issue.level === 'notice' ? 'NOTA' : issue.level === 'incomplete' ? 'NÃO CONFIRMADO' : 'AVISO'} [${issue.code}] ${clean(issue.message)}`);
  if (report.productionError) console.log(clean(report.productionError));
  console.log(`\nCódigo ${report.exitCode}: 0=alinhado; 1=diferenças/alterações locais; 2=verificação incompleta.`);
  console.log(`Relatório: ${path}`);
  console.log('Não foram executados fetch, pull, checkout, switch, reset, stash, clean, push, merge, deploy, promote, alterações de variáveis ou de configuração.');
}

export async function main(argv = process.argv.slice(2)) {
  const options = {};
  for (let index = 0; index < argv.length; index++) {
    const key = argv[index];
    if (!['--repo', '--phase', '--expect-commit', '--report'].includes(key) || !argv[index + 1]) throw Error('Usar: node check-sync.mjs [--repo pasta] [--phase before|after] [--expect-commit SHA-completo] [--report ficheiro-novo.json]');
    options[key] = argv[++index];
  }
  const phase = options['--phase'] || 'before';
  if (!['before', 'after'].includes(phase)) throw Error('Fase inválida.');
  const config = JSON.parse(readFileSync(join(directory, 'sync-config.json'), 'utf8'));
  const report = await inspect(config, { repo: options['--repo'] || config.primaryRepo, phase, expected: options['--expect-commit'] });
  const path = resolve(options['--report'] || join(homedir(), '.codex', 'all-shop-tools', 'sync', 'reports', `${report.at.replace(/[:.]/g, '-')}-${phase}-${randomUUID().slice(0, 8)}.json`));
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(report, null, 2) + '\n', { encoding: 'utf8', flag: 'wx' });
  printReport(report, path);
  return report.exitCode;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().then(code => { process.exitCode = code; }).catch(error => { console.error(`NÃO CONFIRMADO: ${error.message}`); process.exitCode = 2; });
}
