/* global gapi google */

// Array of API discovery doc URLs for APIs
const discoveryDocs = [
  'https://sheets.googleapis.com/$discovery/rest?version=v4',
];

// Authorization scopes required by the API; multiple scopes can be
// included, separated by spaces.
// https://developers.google.com/sheets/api/guides/authorizing
const scope = 'https://www.googleapis.com/auth/spreadsheets';

let tokenClient: any = null;
let gapiInited = false;
let gisInited = false;
let onSignInStatus: ((status: boolean) => void) | null = null;

export function loadGApi(
  apiKey: string,
  clientId: string,
  setSignInStatus: (status: boolean) => void,
) {
  onSignInStatus = setSignInStatus;

  async function initGapiClient() {
    try {
      await gapi.client.init({
        apiKey,
        discoveryDocs,
      });
      gapiInited = true;
    } catch (error) {
      console.log(JSON.stringify(error, null, 2));
    }
  }

  function initTokenClient() {
    tokenClient = google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope,
      callback: (response: any) => {
        if (response.error !== undefined) {
          console.log(JSON.stringify(response, null, 2));
          if (onSignInStatus) {
            onSignInStatus(false);
          }
          return;
        }
        gapi.client.setToken(response);
        if (onSignInStatus) {
          onSignInStatus(true);
        }
      },
    });
    gisInited = true;
  }

  const gapiScript = document.createElement('script');
  gapiScript.src = 'https://apis.google.com/js/api.js';
  gapiScript.async = true;
  gapiScript.defer = true;
  gapiScript.onload = () => gapi.load('client', initGapiClient);
  document.body.appendChild(gapiScript);

  const gisScript = document.createElement('script');
  gisScript.src = 'https://accounts.google.com/gsi/client';
  gisScript.async = true;
  gisScript.defer = true;
  gisScript.onload = () => initTokenClient();
  document.body.appendChild(gisScript);
}

export function handleSignIn() {
  if (!gapiInited || !gisInited || !tokenClient) {
    console.log('Google API client is not initialized yet.');
    return;
  }

  if (gapi.client.getToken() === null) {
    // Prompt the user to select a Google Account and ask for consent
    // when establishing a new session.
    tokenClient.requestAccessToken({ prompt: 'consent' });
  } else {
    // Skip display of account chooser and consent dialog for an existing session.
    tokenClient.requestAccessToken({ prompt: '' });
  }
}

export function handleSignOut() {
  const token = gapiInited ? gapi.client.getToken() : null;
  if (token !== null) {
    google.accounts.oauth2.revoke(token.access_token, () => {});
    gapi.client.setToken(null);
  }
  if (onSignInStatus) {
    onSignInStatus(false);
  }
}

// https://developers.google.com/sheets/api/reference/rest/v4/spreadsheets.values/append
export async function appendRow(
  spreadsheetId: string,
  sheet: string,
  row: any[],
) {
  const response = await gapi.client.sheets.spreadsheets.values.append({
    spreadsheetId,
    range: `${sheet}`,
    valueInputOption: 'USER_ENTERED',
    resource: {
      values: [row],
    },
  });

  return {
    response,
    updatedRange: response.result.updates.updatedRange,
    updatedRows: response.result.updates.updatedRows,
  };
}

export async function getSpreadsheetTitle(spreadsheetId: string) {
  const response = await gapi.client.sheets.spreadsheets.get({
    spreadsheetId,
  });
  return String(response.result.properties.title);
}
