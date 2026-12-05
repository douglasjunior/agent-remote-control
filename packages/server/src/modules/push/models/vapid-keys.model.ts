/** The key pair of the host, both base64url: the public key is what a device subscribes with. */
export type VapidKeys = {
  readonly publicKey: string;
  readonly privateKey: string;
};
