'use strict';
// Fenêtre Scores détachée
(function () {
  let onTop = true;
  const panel = new ScoresPanel(document.getElementById('scores-root'), {
    mode: 'window',
    onDock: () => window.iptv.dockScores(),
    onTop: async () => { onTop = await window.iptv.setScoresOnTop(!onTop); panel.setOnTop(onTop); }
  });
  window.iptv.getScoresOnTop().then((v) => { onTop = v; panel.setOnTop(v); });
  panel.start();
})();
