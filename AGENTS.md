# All-Shop — trabalho e publicação seguros

Antes de cada novo trabalho, executar `npm run sync:before` na worktree escolhida. Ler os avisos: a pasta principal deve estar na `main` atual; branches em desenvolvimento podem ter alterações próprias. Confirmar a branch, o SHA e a base antes de editar. Se a comparação estiver incompleta, não assumir que está tudo sincronizado.

Nunca usar reset, clean, checkout forçado, stash ou substituição de ficheiros para fazer desaparecer diferenças. Preservar alterações locais em cópia verificável e/ou branch de preservação; analisar a utilidade antes de as integrar. Não modificar `sources/` do espelho ChatGPT.

Começar novas branches a partir da `main` atual do GitHub. Preservar o checkout de confirmação única, as moradas portuguesas, a designação pública das variantes e as restantes melhorias aprovadas. A IziGO permanece em testes enquanto não houver autorização explícita para produção.

Depois de cada publicação autorizada, executar `npm run sync:after -- --expect-commit SHA_COMPLETO_DO_MERGE` e confirmar GitHub → Vercel → domínio e a pasta principal. O SHA esperado é o que entrou na `main` depois do merge/squash. Não confundir o SHA anterior da branch de trabalho com o commit publicado.

Não alterar configuração de publicação automática, hooks ou build commands sem mostrar primeiro a configuração atual ao utilizador. Os comandos de sincronização apenas auditam e escrevem relatórios fora do repositório; não integram, não publicam e não corrigem diferenças automaticamente.
