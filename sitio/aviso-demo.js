// Si datos.js tiene la URL del repositorio, el enlace "Ver código" de cada demo apunta a GitHub.
(function () {
  const repo = window.CV && window.CV.enlaces && window.CV.enlaces.repo;
  if (!repo) return;
  document.querySelectorAll('[data-codigo]').forEach(enlace => {
    enlace.href = repo.replace(/\/$/, '') + '/tree/main/' + enlace.dataset.codigo;
  });
})();
