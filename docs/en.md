# Linky (Conso API)

This integration reads the electricity consumption of your **Linky** meter
from Enedis (France) and feeds it into the Gladys energy monitoring. With a
contract such as EDF Tempo, you see what each day cost you according to its
colour.

## Overview

Enedis only opens its API (Data Connect) to approved companies: a private
person cannot call it directly. The integration goes through
[Conso API](https://conso.boris.sh), a free, open-source service that holds
this approval and gives you a personal token to read your own meter. Conso
API stores none of your data.

What you get:

- one **Linky** device per meter (delivery point, PDL or PRM);
- its **daily consumption**, or its **half-hourly consumption** if you choose
  the load curve;
- up to **3 years of history**, fetched little by little;
- the **cost** computed by Gladys from your energy contract.

Readings arrive one day late: Enedis publishes yesterday's consumption
around 8 a.m. The integration reads your meter once a day, a few minutes
after 8 a.m. (French time), and retries only once in the afternoon if
yesterday is not available yet.

Conso API is a free service run by one person: it blocks for months, without
warning, the IP address of installations that call it too often
([its rules](https://conso.boris.sh/blocage-ip)). So the integration **never
makes more than 3 requests a day per meter**, "Test" and "Sync" buttons
included. This counter survives restarts and history reimports.

## Prerequisites

- A Linky meter and an account on the Enedis customer portal
  (mon-compte-particulier.enedis.fr).
- For half-hourly readings: enable the **load curve collection** in your
  Enedis account ("Gérer l'accès à mes données"). Half-hourly data only
  exists from that moment on.
- Gladys Assistant 5.3.0 or later.

## Configuration

1. Go to [conso.boris.sh](https://conso.boris.sh), click the consent button,
   sign in to your Enedis account and accept the data sharing. Copy the
   **token** shown at the end.
2. In Gladys, open the integration's **Configuration** tab and paste the
   token.
3. Optional: enter the **PRM** (14 digits, on your bill) if your token
   covers several meters and you only want one.
4. Choose the **readings**: daily, or every 30 minutes (useful for a
   peak/off-peak or Tempo contract).
5. Choose the **history to import** (365 days by default).
6. Click **Test the connection**: the consumption of the last known day
   shows under the button.
7. Open the **Discovery** tab and add the **Linky** device.
8. In the Gladys **energy settings**, set this Linky as the **main meter**
   and attach your contract to it to get the costs.

The first sync starts within a minute of adding the device, if it is past
8 a.m.; otherwise click **Sync now**. The last 7 days (half-hourly) or the
last year (daily) come at once. Older history then comes one chunk a day:
7 days of half-hours, or 1 year of daily readings. A year of half-hours thus
takes about 7 weeks to fill. For a long history right away, choose daily.

If you switch between daily and half-hourly readings, update the device in
the **Devices** tab: the history of the other granularity is kept, the new
one is fetched little by little.

## Actions

- **Test the connection**: checks the token and shows the last known
  consumption.
- **Sync now**: reads your meters right away. Does nothing if today's sync
  already succeeded.
- **Import the history again**: forgets what was synced and fetches the
  history again, little by little.

Each click on "Test" or "Sync" uses one of the 3 requests of the day.

## Troubleshooting

- **"Conso API refused the token"**: your consent expired or was revoked.
  Give it again on conso.boris.sh and paste the new token. The integration
  stops calling Conso API until then.
- **"Conso API has blocked the IP address"**: too many requests left your
  connection (this integration or another Linky tool). A new token does not
  help and the block can last long. The integration stops by itself; save
  the configuration again only after several days.
- **"Daily limit reached"**: the 3 requests of the day are used, the sync
  goes on tomorrow.
- **"Enedis refused the request"** with half-hourly readings: the load curve
  collection is not enabled, or was only just enabled.
- **"Gladys refused the readings"**: the device is not added, or needs an
  update in the Devices tab after a change of readings.
- **No data for yesterday at 9 a.m.**: Enedis sometimes publishes later; the
  integration retries once in the afternoon, otherwise the next day.
- The integration logs are available from the Gladys interface
  (`LOG_LEVEL=debug` for details). The token never appears in them.
