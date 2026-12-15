## Atualização 2.0.2
Substitua os arquivos preservando as pastas. Não é necessário alterar o Worker para esta correção de autenticação. Teste cadastro, confirmação de e-mail, login e recuperação.

## Atualização visual 2.0.1
Envie os arquivos preservando as pastas. Se já usa v2.0, não é necessário republicar o Worker para esta alteração visual. Backend e regras permanecem iguais ao pacote v2.0.

# MECVANCE Academy 2.0 — candidata a testes
Conhecimento que move a indústria.
Faça backup do Worker e dos dados antes de atualizar. Publique backend/worker.js no Cloudflare mantendo SERVICE_ACCOUNT e ADMIN_UID. Depois envie os arquivos à raiz do GitHub via Upload files. Preserve regras Firestore (acesso direto negado). Não exige Blaze. Teste em ambiente separado antes de produção. Cursos antigos mantêm IDs e notas; edição mantém aprovações antigas; novas aulas começam com 60%. Arquivamento não exclui dados. Certificados são públicos por código aleatório; informe o aluno antes da emissão. PDF via impressão do navegador. Vídeos por links. Não há migração obrigatória. Limite de tamanho do curso permanece.
Pendências: QR, PNG, Instagram, histórico completo, módulos, preview aluno, formatação rica e validação integrada. Não publicar como versão final sem testar.

## Atualização v2.0.3
Substitua os arquivos no GitHub mantendo as pastas. Não altere o Worker ou Firebase se já usa v2.0.2. O temporizador local não remove bloqueios do Firebase. Teste cadastro, reenvio, confirmação e alteração de e-mail com uma conta de teste.

## Atualização v2.1 (obrigatória no Worker)
No Firebase Authentication > Users, copie o UID da conta verificada galdinoprofessor100@gmail.com. No Cloudflare Worker, Settings > Variables and Secrets, ajuste ADMIN_UID para esse UID, preserve SERVICE_ACCOUNT e publique backend/worker.js. Depois publique o frontend no GitHub. Outros perfis administrativos anteriores perdem acesso administrativo, mas seus dados permanecem. A prévia não grava notas nem emite certificados; permite abrir aulas publicadas para inspeção. Teste com Master e aluno.

## Atualização v2.2
Se já publicou o Worker v2.1, atualize apenas o GitHub. Se ainda usa v2.0.3, siga também a etapa obrigatória do Worker v2.1 acima.
