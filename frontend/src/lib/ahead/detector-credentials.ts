import { fromIni } from "@aws-sdk/credential-providers";

/**
 * Who calls the detector and Polly. A server has no AWS profile, so hosting sets a key that may do only that.
 * These names are not AWS_*, because Amplify reserves that prefix and the team's S3 key must stay separate.
 */
export function detectorCredentials() {
  const accessKeyId = process.env.AHEAD_DETECTOR_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.AHEAD_DETECTOR_SECRET_ACCESS_KEY?.trim();
  if (accessKeyId && secretAccessKey) return { accessKeyId, secretAccessKey };
  return fromIni({ profile: process.env.AHEAD_DETECTOR_PROFILE ?? "sygnal" });
}
