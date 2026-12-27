import images from './optimizedImages.json';
type Derivative = {small:string;large:string;smallWidth?:number;largeWidth?:number};
const manifest: Record<string,Derivative> = images;
const lookup = (source:string) => manifest[source] ?? manifest[source.replace(/^https:\/\/www\.all-shop\.net/, '')];
export const storeImage = (source: string, large = false) => {
  const match=lookup(source);
  return match ? (large ? match.large : match.small) : source;
};
// Full URL matching lets new admin uploads remain immediately visible.
export const storeImageSet = (source:string) => {
  const match=lookup(source);
  if (!match) return undefined;
  if (match.smallWidth && match.smallWidth === match.largeWidth) return undefined;
  return `${match.small} ${match.smallWidth ?? 480}w, ${match.large} ${match.largeWidth ?? 1280}w`;
};
