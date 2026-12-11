// Si datos.js tiene la URL del repositorio, el enlace "Ver código" de cada demo apunta a GitHub.
(function () {
  const repo = window.CV && window.CV.enlaces && window.CV.enlaces.repo;
  if (!repo) return;
  document.querySelectorAll('[data-codigo]').forEach(enlace => {
    enlace.href = repo.replace(/\/$/, '') + '/tree/main/' + enlace.dataset.codigo;
  });
})();

/**
 * Muestra que una demo se recalculó: escribe un mensaje con la hora en el elemento
 * de estado y hace destellar los bloques de resultados.
 * @param {HTMLElement} estado Elemento donde va el mensaje (role="status").
 * @param {string} mensaje Texto a mostrar.
 * @param {HTMLElement[]} bloques Resultados a destacar.
 */
window.marcarActualizado = function (estado, mensaje, bloques) {
  const hora = new Date().toLocaleTimeString('es-CL');
  estado.textContent = '✓ ' + mensaje + ' · ' + hora;
  bloques.forEach(bloque => {
    bloque.classList.remove('destello');
    void bloque.offsetWidth; // reinicia la animación aunque se repita el clic
    bloque.classList.add('destello');
  });
};
