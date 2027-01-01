/** Reads barcodes with the camera. Chrome on Android can do this by itself; where it cannot, the button does not show. */
import { useEffect, useRef, useState } from 'preact/hooks';

interface Detector { detect: (v: HTMLVideoElement) => Promise<{ rawValue: string }[]> }
const Reader = () => (globalThis as any).BarcodeDetector as { new (o: { formats: string[] }): Detector; getSupportedFormats: () => Promise<string[]> } | undefined;
export const useCanScan = () => {
  const [can, setCan] = useState(false);
  useEffect(() => { void Reader()?.getSupportedFormats().then(f => setCan(f.includes('ean_13') && !!navigator.mediaDevices)).catch(() => {}); }, []);
  return can;
};
export const Scan = ({ found }: { found: (code: string) => void }) => {
  const video = useRef<HTMLVideoElement>(null);
  const cb = useRef(found);
  cb.current = found;
  const [error, setError] = useState('');
  useEffect(() => {
    let stream: MediaStream | undefined, timer: ReturnType<typeof setTimeout>, over = false;
    void (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        if (over) return stream.getTracks().forEach(t => t.stop());
        const v = video.current!;
        v.srcObject = stream;
        await v.play();
        const reader = new (Reader()!)({ formats: ['ean_13', 'upc_a'] });
        let last = '';
        const look = async () => {
          const code = (await reader.detect(v).catch(() => []))[0]?.rawValue;
          // The same box held in front of the camera counts once.
          if (!over && code && code !== last) { last = code; navigator.vibrate?.(40); cb.current(code); }
          if (!over) timer = setTimeout(look, 250);
        };
        void look();
      } catch { if (!over) setError('The camera could not be opened. Check that the browser may use it.'); }
    })();
    return () => { over = true; clearTimeout(timer); stream?.getTracks().forEach(t => t.stop()); };
  }, []);
  return error ? <p class="error" role="alert">{error}</p> : <div class="shelf-scan"><video ref={video} muted playsInline aria-label="Camera" /><i /></div>;
};
