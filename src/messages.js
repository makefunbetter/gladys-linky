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
    en: 'Conso API refused the token: renew your consent on conso.boris.sh, then paste the new token. No automatic call until then.',
    fr: "Conso API a refusé le jeton : renouvelez votre consentement sur conso.boris.sh, puis collez le nouveau jeton. Plus d'appel automatique d'ici là.",
  },
  blocked: {
    en: 'Conso API has blocked the IP address of this Gladys (too many requests, see conso.boris.sh/blocage-ip). A new token does not help. The integration no longer calls Conso API until you save the configuration again: wait several days before doing so.',
    fr: "Conso API a bloqué l'adresse IP de ce Gladys (trop de requêtes, voir conso.boris.sh/blocage-ip). Un nouveau jeton n'y change rien. L'intégration n'appelle plus Conso API jusqu'au prochain enregistrement de la configuration : attendez plusieurs jours avant de le faire.",
  },
  rate: {
    en: 'Conso API is saturated (rate limit): the integration will try again tomorrow.',
    fr: "Conso API est saturée (limite de débit) : l'intégration réessaiera demain.",
  },
  budget: {
    en: 'Daily limit of Conso API requests reached for this meter (3 a day, as its author asks): the integration will go on tomorrow.',
    fr: "Limite quotidienne de requêtes Conso API atteinte pour ce compteur (3 par jour, comme le demande son auteur) : l'intégration continuera demain.",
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
    en: 'Enedis or Conso API is unavailable: the integration will retry once this afternoon, otherwise tomorrow.',
    fr: "Enedis ou Conso API est indisponible : l'intégration réessaiera une fois cet après-midi, sinon demain.",
  },
  network: {
    en: 'Conso API is unreachable: the integration will retry once this afternoon, otherwise tomorrow.',
    fr: "Conso API est injoignable : l'intégration réessaiera une fois cet après-midi, sinon demain.",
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
      en: 'Sync started: it goes on in the background, check the graphs in a few minutes.',
      fr: 'Synchronisation lancée : elle continue en arrière-plan, consultez les graphiques dans quelques minutes.',
    };
  }
  if (results.every((r) => r.alreadyDone)) {
    return {
      en: 'Already synced today: Enedis publishes new readings once a day, nothing more to fetch before tomorrow.',
      fr: "Déjà synchronisé aujourd'hui : Enedis publie les relevés une fois par jour, rien de plus à récupérer avant demain.",
    };
  }
  const total = results.reduce((sum, r) => sum + r.published, 0);
  const last =
    results
      .map((r) => r.lastDay)
      .filter(Boolean)
      .sort()
      .at(-1) ?? '-';
  const historyFrom = results
    .map((r) => r.historyFrom)
    .filter(Boolean)
    .sort()
    .at(-1);
  const history = historyFrom
    ? {
        en: ` Older history comes back little by little, one chunk a day (now back to ${historyFrom}).`,
        fr: ` L'historique plus ancien arrive petit à petit, un bloc par jour (pour l'instant depuis le ${historyFrom}).`,
      }
    : { en: '', fr: '' };
  return {
    en: `Sync done: ${total} readings sent to Gladys, up to ${last}.${history.en}`,
    fr: `Synchronisation terminée : ${total} relevés envoyés à Gladys, jusqu'au ${last}.${history.fr}`,
  };
}
