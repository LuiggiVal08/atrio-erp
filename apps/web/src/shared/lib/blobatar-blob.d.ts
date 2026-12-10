export type BlobatarOptions = {
  size?: number;
  title?: string;
  palette?: Record<string, string>;
  background?: boolean | 'circle' | 'squircle' | 'square';
};
export declare function blobatar(name: string, options?: BlobatarOptions): string;
