// The desktop window proves itself to the loopback gateway with a per-run
// session token. Electron's main process adds it to the window's own API
// requests, so neither the page nor the gateway ever hands the token out.

export const SESSION_HEADER = 'X-Babuni-Session'

/**
 * @param webRequest `session.webRequest` of the window's session
 * @param isOwnWindow whether a webContents id is the Babuni Admin window
 */
export function attachSessionHeader(webRequest, {origin, token, isOwnWindow}) {
  const prefix = origin + '/local-connections-api'
  webRequest.onBeforeSendHeaders({urls: [prefix + '*']}, (details, callback) => {
    const requestHeaders = {...details.requestHeaders}
    for (const name of Object.keys(requestHeaders)) {
      if (name.toLowerCase() === SESSION_HEADER.toLowerCase()) delete requestHeaders[name]
    }
    const path = details.url.slice(prefix.length)
    if (details.url.startsWith(prefix) && /^(?:[/?]|$)/.test(path) && isOwnWindow(details.webContentsId)) {
      requestHeaders[SESSION_HEADER] = token
    }
    callback({requestHeaders})
  })
}
