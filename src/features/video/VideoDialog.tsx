import { useState } from 'react';
import { Button, Modal } from '../../components/ui';
import { isRecording, useVideo, type VideoKind } from './videoStore';

const KINDS: { id: VideoKind; title: string; text: string }[] = [
  { id: 'walk', title: 'Walk-through', text: 'Starts outside the main entrance door and walks through every room at eye height, stopping in each room to turn a full 360°.' },
  { id: 'overview', title: 'Overall fly-around', text: 'Starts at the main entrance, rises up, circles the whole flat once and ends in top view.' },
];

const SIZES = [
  { h: 720, w: 1280, label: '720p (faster, smaller file)' },
  { h: 1080, w: 1920, label: '1080p Full HD' },
];

export function VideoDialog({ onClose, projectName, roomNames, isDemo, heightsAssumed }: {
  onClose: () => void; projectName: string; roomNames?: Record<string, string>; isDemo: boolean; heightsAssumed: boolean;
}) {
  const { job, start, cancel, clear } = useVideo();
  const [kind, setKind] = useState<VideoKind>('walk');
  const [h, setH] = useState(1080);
  const busy = isRecording(job);
  const supported = typeof VideoEncoder !== 'undefined';

  const close = () => {
    if (busy) return; // keep the dialog open while recording
    onClose();
  };

  return (
    <Modal title="Make a video" onClose={close}>
      {!busy && job?.status !== 'done' && (
        <div className="space-y-4">
          <fieldset className="space-y-2">
            <legend className="mb-1 text-xs font-medium text-stone-600">Video</legend>
            {KINDS.map((k) => (
              <label key={k.id} className={`flex cursor-pointer gap-3 rounded-lg p-3 ring-1 ${kind === k.id ? 'bg-amber-50 ring-amber-400' : 'ring-stone-200 hover:bg-stone-50'}`}>
                <input type="radio" name="video-kind" className="mt-1" checked={kind === k.id} onChange={() => setKind(k.id)} />
                <span>
                  <span className="block text-sm font-medium">{k.title}</span>
                  <span className="block text-xs text-stone-600">{k.text}</span>
                </span>
              </label>
            ))}
          </fieldset>
          <label className="block text-xs">
            <span className="mb-1 block font-medium text-stone-600">Size</span>
            <select className="w-full rounded-md border border-stone-300 bg-white px-2 py-1.5 text-sm" value={h} onChange={(e) => setH(+e.target.value)} aria-label="Video size">
              {SIZES.map((s) => <option key={s.h} value={s.h}>{s.label}</option>)}
            </select>
          </label>
          <p className="text-xs text-stone-600">
            The video shows your current design: finishes, furniture, lights and time of day. It is made on this computer
            (nothing is uploaded) and saved as an MP4 file. It takes a few minutes; keep this tab open.
          </p>
          {job?.status === 'error' && <p className="rounded bg-red-50 p-2 text-xs text-red-800" role="alert">The video could not be made: {job.error}</p>}
          {job?.status === 'cancelled' && <p className="rounded bg-stone-100 p-2 text-xs text-stone-700">The last video was cancelled.</p>}
          {!supported && <p className="rounded bg-red-50 p-2 text-xs text-red-800" role="alert">This browser cannot make videos. Please use a recent Chrome, Edge or Safari.</p>}
          <div className="flex justify-end gap-2">
            <Button onClick={onClose}>Close</Button>
            <Button variant="primary" disabled={!supported} onClick={() => {
              const size = SIZES.find((s) => s.h === h)!;
              start({ kind, width: size.w, height: size.h, fps: 30, projectName, roomNames, isDemo, heightsAssumed });
            }}>Make video</Button>
          </div>
        </div>
      )}

      {busy && job && (
        <div className="space-y-3" aria-live="polite">
          <p className="text-sm font-medium">{job.kind === 'walk' ? 'Walk-through' : 'Overall fly-around'} - {job.height}p</p>
          <p className="text-xs text-stone-600">
            {job.status === 'planning' || job.status === 'starting' ? 'Planning the route from the main entrance…'
              : job.status === 'finishing' ? 'Finishing the file…' : `Recording… ${Math.round(job.progress * 100)}%`}
          </p>
          <div className="h-2 overflow-hidden rounded-full bg-stone-200" role="progressbar" aria-label="Video progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(job.progress * 100)}>
            <div className="h-full bg-amber-500 transition-[width]" style={{ width: `${Math.round(job.progress * 100)}%` }} />
          </div>
          {job.note && <p className="rounded bg-amber-50 p-2 text-xs text-amber-900">{job.note}</p>}
          <p className="text-[11px] text-stone-500">The 3D view behind this window shows the frames being recorded.</p>
          <div className="flex justify-end">
            <Button variant="danger" onClick={cancel}>Cancel</Button>
          </div>
        </div>
      )}

      {job?.status === 'done' && job.url && (
        <div className="space-y-3">
          <video src={job.url} controls className="w-full rounded-lg bg-black" aria-label="Video preview" />
          <p className="text-xs text-stone-600">
            Saved to your Downloads folder as <b>{job.filename}</b> ({job.seconds} s, {job.sizeMB} MB).
          </p>
          {job.note && <p className="rounded bg-amber-50 p-2 text-xs text-amber-900">{job.note}</p>}
          <div className="flex justify-end gap-2">
            <a className="inline-flex items-center rounded-md px-3 py-1.5 text-sm font-medium ring-1 ring-stone-300 hover:bg-stone-50" href={job.url} download={job.filename}>Download again</a>
            <Button onClick={() => clear()}>Make another</Button>
            <Button variant="primary" onClick={onClose}>Done</Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
