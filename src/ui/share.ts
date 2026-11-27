/**
 * Keep a picture of the view: the share sheet where it can carry a file
 * (most phones), a download everywhere else. Returns what to say, or
 * nothing when the sheet said it.
 */
export async function savePicture(blob: Blob, name: string): Promise<string | undefined> {
  const file = new File([blob], `${name}.png`, { type: 'image/png' })
  if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name })
      return undefined
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return undefined
    }
  }
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = file.name
  link.click()
  setTimeout(() => {
    URL.revokeObjectURL(url)
  }, 10_000)
  return 'Picture saved'
}

/**
 * Keep a clip: the share sheet where it can carry the video (most phones),
 * a download everywhere else. Must be called inside a press, or the sheet
 * will not open. Returns what to say, or nothing when the sheet said it.
 */
export async function saveClip(
  blob: Blob,
  name: string,
  extension: string,
): Promise<string | undefined> {
  const file = new File([blob], `${name}.${extension}`, { type: blob.type })
  if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name })
      return undefined
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return undefined
    }
  }
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = file.name
  link.click()
  setTimeout(() => {
    URL.revokeObjectURL(url)
  }, 30_000)
  return 'Clip saved'
}

/**
 * Share a planet's link by copying it. Native link sharing can leave the
 * Windows share-target picker stalled above the browser, outside the app's
 * control. Link sharing stays in the page; file sharing is separate.
 * Returns what the person should be told.
 */
export async function shareLink(url: string): Promise<string> {
  try {
    await navigator.clipboard.writeText(url)
    return 'Link copied'
  } catch {
    // No clipboard (an insecure origin, a refused permission):
    // the address bar already holds the link, so point there.
    return 'Copy the link from the address bar'
  }
}

/**
 * Send a postcard: the picture and a link back to the place it shows,
 * through the share sheet where it can carry a file. Elsewhere the
 * picture is downloaded and the link copied, so it can go with it.
 * Returns what to say, or nothing when the sheet said it.
 */
export async function sendPostcard(
  blob: Blob,
  name: string,
  title: string,
  url: string,
): Promise<string | undefined> {
  const file = new File([blob], `${name}.png`, { type: 'image/png' })
  if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
    try {
      // The link in the text too: a sheet that carries a file often drops the url.
      await navigator.share({ files: [file], title, text: `${title} ${url}`, url })
      return undefined
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return undefined
    }
  }
  const saved = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = saved
  link.download = file.name
  link.click()
  setTimeout(() => {
    URL.revokeObjectURL(saved)
  }, 10_000)
  try {
    await navigator.clipboard.writeText(url)
    return 'Postcard saved · link copied'
  } catch {
    return 'Postcard saved'
  }
}
