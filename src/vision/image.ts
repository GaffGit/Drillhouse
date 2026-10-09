/** Same shape as the browser's ImageData, so canvas output can be passed straight in. */
export interface RgbaImage {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}
