import * as ImageManipulator from 'expo-image-manipulator';

/**
 * Resize a captured photo to max 1280px wide + JPEG quality 0.6 before
 * upload. Evidence photos stay readable (shopfront, shelf, receipt) while
 * upload size drops roughly 65% versus full-resolution captures, which
 * dominates a salesperson's monthly data quota at 60 photos/day.
 */
export async function compressPhotoUri(uri: string): Promise<string> {
  try {
    const result = await ImageManipulator.manipulateAsync(
      uri,
      [{ resize: { width: 1280 } }],
      { compress: 0.6, format: ImageManipulator.SaveFormat.JPEG },
    );
    return result.uri ?? uri;
  } catch {
    return uri;
  }
}
