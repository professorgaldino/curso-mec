# MEC Academy — pacote consolidado

Extraia o ZIP e envie os arquivos e pastas diretamente à raiz do repositório curso-mec, branch main. Preserve as configurações já publicadas no Firebase e Cloudflare. O endereço da API já está configurado.

IMPORTANTE: backend/worker.js é a cópia original do repositório inicial, não a versão 1.1.1 instalada posteriormente no Cloudflare. Não publique esse arquivo no Cloudflare nem substitua o Worker ativo. As regras do Firestore também são a cópia original; não reaplique sem revisão. Nenhuma chave privada está incluída.

Após publicação, teste em janela anônima, entre como administrador, crie um curso de teste com identificador novo e duas aulas. Teste reprovação, aprovação, bloqueio e acesso como aluno.

A interface oferece cadastro visual de cursos, aulas e questões, nota mínima, XP e progresso. Edição de cursos publicados, turmas, módulos independentes, certificados e relatórios avançados continuam pendentes. Testes integrados e auditoria de segurança ainda necessários antes do uso com dados reais de alunos.
