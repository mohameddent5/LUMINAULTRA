/**
 * What the app tells a clinician about where a patient's photograph goes.
 *
 * The wording has to stay true for the build it is shown in. On the static build (VITE_STATIC, what
 * luminaultra-sandy serves) there is no server at all: no /api, no accounts, and every saved case lives in
 * this browser's localStorage. On the full build the app keeps the clinic's records on its own server, so
 * the same sentence would be a lie there - hence the two variants, chosen by the build.
 *
 * Nothing here may be softened into marketing: "never uploaded" is a promise a clinician will repeat to a
 * patient. If a path is ever added that sends a photo anywhere, this file changes first.
 */

/** The one-line guarantee, shown in the small banner. */
export const PRIVACY_SHORT = "Photos are read on this device and never uploaded.";

/** The full statement for the Patient files screen. */
export function privacyDetail(staticBuild: boolean): string {
  return staticBuild
    ? "Photos are read on this device and never uploaded: the tooth reading runs in this browser. Saved cases, including their thumbnails, stay in this browser too, so clearing the browser's data deletes them. Nothing about a patient is sent to a server."
    : "Photos are read on this device and never uploaded for the reading: it runs in this browser. A saved case, including its thumbnails, is stored in your clinic account on this server so it follows you to another device.";
}
