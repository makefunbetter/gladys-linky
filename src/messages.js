// -----------------------------------------------------------------------------
// User-facing messages (connection status, action results), in English and
// French. Never a token nor a raw Conso API response in them.
// -----------------------------------------------------------------------------

const STATUS = {
  config: {
    en: 'Paste your Conso API token in the configuration.',
    fr: 'Collez votre jeton Conso API dans la configuration.',
  },
  expired: {
    en: 'Your Conso API token has expired: get a new one on conso.boris.sh.',
    fr: 'Votre jeton Conso API a expiré : obtenez-en un nouveau sur conso.boris.sh.',
  },
  prm: {
    en: 'The token gives no access to this meter (PRM): check the PRM of the configuration.',
    fr: 'Le jeton ne donne pas accès à ce compteur (PDL) : vérifiez le PDL de la configuration.',
  },
  auth: {
    en: 'Conso API refused the token: renew your consent on conso.boris.sh.',
    fr: 'Conso API a refusé le jeton : renouvelez votre consentement sur conso.boris.sh.',
  },
  request: {
    en: 'Enedis refused the request. If you chose half-hourly readings, enable the load curve collection in your Enedis account.',
    fr: 'Enedis a refusé la requête. Si vous avez choisi la demi-heure, activez la collecte de la courbe de charge dans votre espace client Enedis.',
  },
  device: {
    en: 'Gladys refused the readings: open the Devices tab and update (or add) the Linky device.',
    fr: "Gladys a refusé les relevés : ouvrez l'onglet Appareils et mettez à jour (ou ajoutez) l'appareil Linky.",
  },
  server: {
    en: 'Enedis or Conso API is unavailable, the integration will retry later.',
    fr: "Enedis ou Conso API est indisponible, l'intégration réessaiera plus tard.",
  },
  network: {
    en: 'Conso API is unreachable, the integration will retry later.',
    fr: "Conso API est injoignable, l'intégration réessaiera plus tard.",
  },
  format: {
    en: 'Conso API answered in an unexpected way.',
    fr: 'Conso API a répondu de façon inattendue.',
  },
  no_device: {
    en: 'Token OK. Add your Linky from the Discovery tab to start the sync.',
    fr: "Jeton OK. Ajoutez votre Linky depuis l'onglet Découverte pour lancer la synchronisation.",
  },
};

/** Connection-status message for an error code (falls back to `network`). */
export const statusMessage = (code) => STATUS[code] ?? STATUS.network;

const formatKwh = (kwh, locale) =>
  kwh.toLocaleString(locale, { maximumFractionDigits: 2, minimumFractionDigits: 0 });

export function testResultMessage({ prms, day, kwh }) {
  const list = prms.join(', ');
  if (day === undefined) {
    return {
      en: `Connected. Meter(s): ${list}. Enedis has no recent reading yet.`,
      fr: `Connecté. Compteur(s) : ${list}. Enedis n'a pas encore de relevé récent.`,
    };
  }
  return {
    en: `Connected. Meter(s): ${list}. Consumption on ${day}: ${formatKwh(kwh, 'en')} kWh.`,
    fr: `Connecté. Compteur(s) : ${list}. Consommation du ${day} : ${formatKwh(kwh, 'fr')} kWh.`,
  };
}

export function syncResultMessage(results) {
  if (results.length === 0) return STATUS.no_device;
  const failed = results.find((r) => r.error);
  if (failed) {
    const reason = statusMessage(failed.error.code);
    return { en: `Sync failed. ${reason.en}`, fr: `Échec de la synchronisation. ${reason.fr}` };
  }
  if (results.some((r) => r.pending)) {
    return {
      en: 'Sync started: the history download goes on in the background, check the graphs in a few minutes.',
      fr: "Synchronisation lancée : le téléchargement de l'historique continue en arrière-plan, consultez les graphiques dans quelques minutes.",
    };
  }
  const total = results.reduce((sum, r) => sum + r.published, 0);
  const last =
    results
      .map((r) => r.lastDay)
      .filter(Boolean)
      .sort()
      .at(-1) ?? '-';
  return {
    en: `Sync done: ${total} readings sent to Gladys, up to ${last}.`,
    fr: `Synchronisation terminée : ${total} relevés envoyés à Gladys, jusqu'au ${last}.`,
  };
}
