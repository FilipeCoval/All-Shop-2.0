# Verificação antes do trabalho e depois da publicação

```powershell
npm run sync:before
npm run sync:after -- --expect-commit SHA_COMPLETO_APROVADO_NA_MAIN
```

Executar na worktree em que se vai trabalhar. `--repo "C:/caminho"` permite indicar outra pasta. O SHA esperado é o resultado do merge/squash na `main`, não necessariamente o SHA da branch antes do merge.

O verificador lê branches, worktrees, estado staged/unstaged/untracked, hashes dos ficheiros alterados, a `main` real no GitHub, a configuração da Vercel, o deployment promovido e o identificador dentro dos bundles servidos por `all-shop.net` e `www.all-shop.net`. Resolve esse deployment para o commit Git. Não presume que o ficheiro de versão e o bundle pertencem à mesma publicação.

Os relatórios novos ficam em `%USERPROFILE%/.codex/all-shop-tools/sync/reports`, fora do repositório, e não substituem relatórios existentes. A consulta utiliza a sessão Vercel já autorizada, sem imprimir tokens ou ler variáveis secretas. Node, Git e Vercel CLI 69.12.0 são os requisitos; a versão do CLI está fixada para tornar as consultas reproduzíveis.

- Código **0**: cadeia aprovada alinhada e pasta principal sem diferenças que exijam intervenção. Branches de desenvolvimento podem ter alterações próprias, assinaladas como notas.
- Código **1**: diferença que exige revisão, por exemplo pasta principal atrasada/suja, branch escolhida para novo trabalho baseada numa `main` antiga ou produção/domínio diferente do commit aprovado.
- Código **2**: verificação incompleta por rede, autenticação ou informação em falta. Não é confirmação de sincronização.

O comando não executa fetch, pull, checkout, switch, reset, clean, stash, merge, push, deploy ou promote. Não altera hooks, variáveis, build commands ou publicação automática. Se faltar o objeto Git da `main`, pede uma atualização explícita das referências em vez de fazer alterações escondidas. As regras em `AGENTS.md` exigem a verificação em cada novo trabalho e depois de publicar; não foram adicionados hooks de publicação nem prebuilds que dependam de credenciais locais.

## Configuração observada em 31/12/2026

- Projeto Vercel: `all-shop-2-0`, ligado a `FilipeCoval/All-Shop-2.0` no GitHub.
- Branch de produção: `main`; `gitProviderOptions.createDeployments = enabled`.
- Atribuição automática de domínios ativa; sem deploy hooks configurados.
- Framework Vite; build command/output/root directory sem override no projeto. `npm run build` continua o comando existente da aplicação.
- A `main` não desativa deployments em `vercel.json`; branches de trabalho geram previews segundo a integração existente.
- `codex/izigo-integration` tem uma exceção apenas nessa branch: `git.deploymentEnabled.codex/izigo-integration = false`. O preview IziGO continua a ser preparado explicitamente em testes.
- O workflow GitHub existente `loyalty-emulator.yml` é de testes; não foi alterado.

Nenhuma destas definições foi modificada por este trabalho.

## Preservação da pasta principal

Foram encontrados `config/emails/README.md` modificado e `tests/catalogBrowser.test.mjs` novo. Ambos foram copiados byte a byte para uma pasta externa com manifesto SHA-256 antes de qualquer sincronização. A pasta principal avançou de `84093d4` para a `main` com fast-forward, mantendo os dois ficheiros intactos.

A documentação local contém atualizações de estado de emails/suporte que não estavam na `main` e deve ser conservada como registo, sem executar novas ações no Firebase/Cloudflare. O teste de catálogo é autónomo e acrescenta cobertura útil de filtros e marcas em 320, 390, 768 e 1280 px; foi validado na base atual e integrado, sem alterar o original preservado.
