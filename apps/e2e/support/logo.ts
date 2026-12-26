/** An invented logo, a 64 px orange square: `LOGO` for `setFiles` on a file chooser, `logoForm()` for the API. */
export const LOGO = {
  name: 'logo.png',
  mimeType: 'image/png',
  buffer: Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAAT0lEQVR42u3PQQkAAAgEsEthUdP7M4JvYbACy3S9FgEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQGBywJ9TCFpNWCOBAAAAABJRU5ErkJggg==',
    'base64',
  ),
};

export function logoForm(): FormData {
  const form = new FormData();
  form.set('file', new Blob([LOGO.buffer], { type: LOGO.mimeType }), LOGO.name);
  return form;
}
