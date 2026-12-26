/* global gapi google */

// Array of API discovery doc URLs for APIs
const discoveryDocs = [
  'https://sheets.googleapis.com/$discovery/rest?version=v4',
];

// Authorization scopes required by the API; multiple scopes can be
// included, separated by spaces.
// https://developers.google.com/sheets/api/guides/authorizing
const scope = 'https://www.googleapis.com/auth/spreadsheets';

// Key for persisting the short-lived token across reloads
const TOKEN_STORAGE_KEY = 'sheety_gapi_token';

let tokenClient: any = null;
let gapiInited = false;
let gisInited = false;
let onSignInStatus: ((status: boolean) => void) | null = null;
let silentAttemptInFlight = false;

function saveToken(response: any) {
  // GIS returns expires_in in seconds (usually 3599). Subtract 60s as a safety buffer.
  const expiresAt = Date.now() + (Number(response.expires_in) - 60) * 1000;
  localStorage.setItem(
    TOKEN_STORAGE_KEY,
    JSON.stringify({ token: response, expiresAt }),
  );
}

function loadCachedToken(): any | null {
  try {
    const raw = localStorage.getItem(TOKEN_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.token || !parsed.token.access_token || Date.now() >= parsed.expiresAt) {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
      return null;
    }
    return parsed.token;
  } catch {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    return null;
  }
}

function clearCachedToken() {
  localStorage.removeItem(TOKEN_STORAGE_KEY);
}

function maybeRestoreSession() {
  if (!gapiInited || !gisInited || !tokenClient) return;

  const cached = loadCachedToken();
  if (cached) {
    gapi.client.setToken(cached);
    if (onSignInStatus) {
      onSignInStatus(true);
    }
    return;
  }

  // Try a silent token fetch with no UI once both scripts are ready
  silentAttemptInFlight = true;
  tokenClient.requestAccessToken({ prompt: 'none' });
}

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
      maybeRestoreSession();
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
          // If the silent attempt on load failed, stay signed out quietly.
          if (silentAttemptInFlight) {
            silentAttemptInFlight = false;
            if (onSignInStatus) {
              onSignInStatus(false);
            }
            return;
          }
          console.log(JSON.stringify(response, null, 2));
          if (onSignInStatus) {
            onSignInStatus(false);
          }
          return;
        }
        silentAttemptInFlight = false;
        gapi.client.setToken(response);
        saveToken(response);
        if (onSignInStatus) {
          onSignInStatus(true);
        }
      },
    });
    gisInited = true;
    maybeRestoreSession();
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

  // Empty string asks for consent only on first authorization, not every reload.
  tokenClient.requestAccessToken({ prompt: '' });
}

export function handleSignOut() {
  const token = gapiInited ? gapi.client.getToken() : null;
  if (token !== null) {
    google.accounts.oauth2.revoke(token.access_token, () => {});
    gapi.client.setToken(null);
  }
  clearCachedToken();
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

