/**
 * Recuperação da abertura do site, injetada no index.html pelo inject-meta-tags.
 *
 * Se o bundle não carrega (conexão cortada no meio do download), nada do app
 * roda e a tela fica em branco. Este script não depende do bundle: recarrega
 * sozinho até 2 vezes e, se não resolver, mostra um aviso com botão.
 *
 * Roda no navegador via `toString()`: precisa ser autocontido.
 */
export function recuperarAbertura() {
  var CHAVE = 'rm-recargas-abertura';
  var MAX_RECARGAS = 2;
  var JANELA_MS = 60000;
  var DEMORA_MS = 15000;
  var recarregando = false;

  function appAbriu() {
    var root = document.getElementById('root');
    return !!root && root.childElementCount > 0;
  }

  function mostrarAviso(titulo, texto) {
    if (appAbriu()) return;
    var aviso = document.getElementById('aviso-abertura');
    if (!aviso) return;
    document.getElementById('aviso-abertura-titulo').textContent = titulo;
    document.getElementById('aviso-abertura-texto').textContent = texto;
    aviso.style.display = 'flex';
  }

  // true quando ainda cabe recarregar sozinho; sem sessionStorage, nunca
  // recarrega, para não entrar em laço.
  function podeRecarregar() {
    try {
      var agora = Date.now();
      var recentes = JSON.parse(sessionStorage.getItem(CHAVE) || '[]').filter(
        function (t) {
          return agora - t < JANELA_MS;
        }
      );
      if (recentes.length >= MAX_RECARGAS) return false;
      sessionStorage.setItem(CHAVE, JSON.stringify(recentes.concat(agora)));
      return true;
    } catch {
      return false;
    }
  }

  function aoFalhar(evento) {
    var alvo = evento.target;
    if (!alvo || alvo.tagName !== 'SCRIPT') return;
    if (String(alvo.src).indexOf('/_expo/static/') === -1) return;
    if (recarregando || appAbriu()) return;
    if (navigator.onLine !== false && podeRecarregar()) {
      recarregando = true;
      setTimeout(function () {
        location.reload();
      }, 1000);
      return;
    }
    mostrarAviso(
      'Não foi possível abrir o Rota Mestre',
      'A conexão falhou ao carregar o sistema. Confira a internet e tente de novo.'
    );
  }

  // Erro de carga de script não borbulha: só a fase de captura o vê.
  window.addEventListener('error', aoFalhar, true);

  document.addEventListener('DOMContentLoaded', function () {
    var root = document.getElementById('root');
    var botao = document.getElementById('aviso-abertura-botao');
    if (botao) {
      botao.addEventListener('click', function () {
        location.reload();
      });
    }
    if (root) {
      new MutationObserver(function (_, observador) {
        if (!appAbriu()) return;
        observador.disconnect();
        var aviso = document.getElementById('aviso-abertura');
        if (aviso) aviso.style.display = 'none';
      }).observe(root, { childList: true });
    }
  });

  setTimeout(function () {
    if (!recarregando) {
      mostrarAviso(
        'O Rota Mestre está demorando para abrir',
        'A internet pode estar lenta. Aguarde mais um pouco ou tente de novo.'
      );
    }
  }, DEMORA_MS);
}

export const avisoAberturaHtml = `
    <!-- Aviso de falha ao abrir (escondido; controlado por recuperar-abertura.js) -->
    <div id="aviso-abertura" role="alert" style="display:none;position:fixed;inset:0;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:24px;text-align:center;background:#284093;color:#fff;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif">
      <strong id="aviso-abertura-titulo" style="font-size:20px"></strong>
      <span id="aviso-abertura-texto" style="font-size:16px;line-height:1.5;max-width:420px"></span>
      <button id="aviso-abertura-botao" type="button" style="margin-top:12px;padding:12px 24px;border:0;border-radius:8px;background:#fff;color:#284093;font-size:16px;font-weight:600;cursor:pointer">Tentar de novo</button>
    </div>
`;
