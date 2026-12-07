# Linky (Conso API)

This integration reads the electricity consumption of your **Linky** meter
from Enedis (France) and feeds it into the Gladys energy monitoring,
**without a Gladys Plus subscription**.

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
- up to **3 years of history** imported at the first sync;
- the **cost** computed by Gladys from your energy contract.

Readings arrive one day late: Enedis publishes yesterday's consumption
around 8 a.m. The integration reads your meter once a day from 8 a.m.
(French time), then retries every 2 hours until yesterday is available.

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
8 a.m.; otherwise click **Sync now**. Importing a half-hourly history takes a
few minutes.

If you switch between daily and half-hourly readings, update the device in
the **Devices** tab: the history of the other granularity is kept, the new
one is imported from the start.

## Actions

- **Test the connection**: checks the token and shows the last known
  consumption.
- **Sync now**: reads your meters right away, without waiting for tomorrow.
- **Import the history again**: forgets what was synced and downloads the
  whole chosen history again.

## Troubleshooting

- **"Conso API refused the token"**: your consent expired or was revoked.
  Give it again on conso.boris.sh and paste the new token.
- **"Enedis refused the request"** with half-hourly readings: the load curve
  collection is not enabled, or was only just enabled.
- **"Gladys refused the readings"**: the device is not added, or needs an
  update in the Devices tab after a change of readings.
- **No data for yesterday at 9 a.m.**: Enedis sometimes publishes later; the
  integration retries every 2 hours.
- Conso API is a free service shared by all its users: the integration calls
  it at most once a day per meter in normal operation. Avoid clicking "Sync
  now" over and over.
- The integration logs are available from the Gladys interface
  (`LOG_LEVEL=debug` for details). The token never appears in them.
