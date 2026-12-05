import {
  decodePreviewAck,
  decodePreviewFrame,
  encodePreviewAck,
  encodePreviewFrame,
  isPreviewRequestId,
  parsePreviewPayload,
  PREVIEW_FRAME_TYPES,
  PreviewAckCounter,
  PreviewSendWindow,
  previewRequestFrameSchema,
  previewWindowCost,
} from './preview-frames.js';


describe('preview frames', () => {
  it('should round-trip a frame with a JSON payload', () => {
    const head = { method: 'GET', path: '/index.html', headers: [['accept', '*/*']] };

    const frame = decodePreviewFrame(encodePreviewFrame(PREVIEW_FRAME_TYPES.request, 7, head));

    expect(frame).toMatchObject({ type: PREVIEW_FRAME_TYPES.request, requestId: 7 });
    expect(parsePreviewPayload(previewRequestFrameSchema, frame!)).toEqual(head);
  });

  it('should round-trip raw bytes and read a frame from an array buffer', () => {
    const bytes = encodePreviewFrame(PREVIEW_FRAME_TYPES.responseBody, 0xffff_ffff, new Uint8Array([1, 2, 3]));

    const frame = decodePreviewFrame(bytes.buffer as ArrayBuffer);

    expect([...frame!.payload]).toEqual([1, 2, 3]);
    expect(frame!.requestId).toBe(0xffff_ffff);
  });

  it('should reject bytes that are not a frame', () => {
    expect(decodePreviewFrame(new Uint8Array([1, 0, 0]))).toBeNull();
    expect(decodePreviewFrame(new Uint8Array([99, 0, 0, 0, 1]))).toBeNull();
  });

  it('should reject a payload that is not JSON or does not match the schema', () => {
    const notJson = decodePreviewFrame(encodePreviewFrame(PREVIEW_FRAME_TYPES.request, 1, new Uint8Array([123])))!;
    const wrong = decodePreviewFrame(encodePreviewFrame(PREVIEW_FRAME_TYPES.request, 1, { method: '' }))!;

    expect(parsePreviewPayload(previewRequestFrameSchema, notJson)).toBeNull();
    expect(parsePreviewPayload(previewRequestFrameSchema, wrong)).toBeNull();
  });

  it('should count only body frames against the window', () => {
    const body = decodePreviewFrame(encodePreviewFrame(PREVIEW_FRAME_TYPES.responseBody, 1, new Uint8Array(10)))!;
    const end = decodePreviewFrame(encodePreviewFrame(PREVIEW_FRAME_TYPES.responseEnd, 1))!;

    expect(previewWindowCost(body)).toBe(10);
    expect(previewWindowCost(end)).toBe(0);
  });

  it('should round-trip an acknowledgement and read a malformed one as nothing', () => {
    const ack = decodePreviewFrame(encodePreviewAck(70_000))!;
    const malformed = decodePreviewFrame(encodePreviewFrame(PREVIEW_FRAME_TYPES.ack, 0, new Uint8Array(2)))!;

    expect(decodePreviewAck(ack)).toBe(70_000);
    expect(decodePreviewAck(malformed)).toBe(0);
  });

  it('should accept only integer request ids that fit 32 bits', () => {
    expect(isPreviewRequestId(0)).toBe(true);
    expect(isPreviewRequestId(0x1_0000_0000)).toBe(false);
    expect(isPreviewRequestId(1.5)).toBe(false);
  });

  describe('PreviewSendWindow', () => {
    it('should hold a reservation that does not fit until bytes are acknowledged', async () => {
      const window = new PreviewSendWindow(100);
      await window.reserve(80);
      let reserved = false;
      const pending = window.reserve(40).then(() => {
        reserved = true;
      });

      await Promise.resolve();
      expect(reserved).toBe(false);
      window.acknowledge(50);
      await pending;

      expect(reserved).toBe(true);
    });

    it('should let a reservation larger than the window through when nothing is in flight', async () => {
      const window = new PreviewSendWindow(10);

      await expect(window.reserve(50)).resolves.toBeUndefined();
    });

    it('should release every waiter when it opens', async () => {
      const window = new PreviewSendWindow(10);
      await window.reserve(10);
      const pending = window.reserve(10);

      window.open();

      await expect(pending).resolves.toBeUndefined();
    });
  });

  describe('PreviewAckCounter', () => {
    it('should acknowledge in steps and flush what is left', () => {
      const sent: number[] = [];
      const counter = new PreviewAckCounter(bytes => sent.push(bytes), 100);

      counter.consumed(60);
      counter.consumed(60);
      counter.consumed(10);
      counter.flush();
      counter.flush();

      expect(sent).toEqual([120, 10]);
    });
  });
});
