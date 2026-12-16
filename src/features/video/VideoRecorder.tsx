import { useThree, type RootState } from '@react-three/fiber';
import { useEffect } from 'react';
import * as THREE from 'three';
import type { DesignState } from '../../types/design';
import { roomAt, roomDisplayName, type SceneIndex } from '../../viewer/sceneIndex';
import { useVideo, type VideoJob } from './videoStore';
import { findMainEntrance, planWalkRoute } from './routePlanner';
import { overviewAnimator, walkAnimator, type CameraAnimator } from './cameraPaths';
import { Mp4Encoder } from './mp4Encoder';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const slug = (s: string) => s.replace(/[^\w-]+/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '');

/**
 * Lives inside the editor's <Canvas>. When a video job starts it pauses the normal render loop,
 * renders every frame with its own camera at the video size, draws the captions, encodes to MP4,
 * then restores the viewer.
 */
export function VideoRecorder({ design, index }: { design: DesignState; index: SceneIndex }) {
  const jobId = useVideo((s) => (s.job?.status === 'starting' ? s.job.id : null));
  const get = useThree((s) => s.get);

  useEffect(() => {
    if (jobId === null) return;
    const job = useVideo.getState().job!;
    void record(job, design, index, get);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobId]);
  return null;
}

async function record(job: VideoJob, design: DesignState, index: SceneIndex, get: () => RootState) {
  const { update } = useVideo.getState();
  const cancelled = () => useVideo.getState().job?.id !== job.id || !!useVideo.getState().job?.cancelRequested;
  const state = get();
  const gl = state.gl;
  const scene = state.scene;
  const prevRatio = gl.getPixelRatio();
  let encoder: Mp4Encoder | null = null;
  state.setFrameloop('never');
  try {
    update({ status: 'planning', progress: 0 });
    await sleep(350); // let the viewer switch walls / ceiling for the recording
    const plan = index.plan;
    const roomName = (x: number, z: number) => {
      const r = roomAt(plan, x, z);
      return r ? roomDisplayName(r, job.roomNames) : null;
    };
    let anim: CameraAnimator;
    let note: string | undefined;
    if (job.kind === 'walk') {
      const route = planWalkRoute(index, design);
      if (!route.entrance) note = 'No main entrance door was found in the model, so the walk starts inside the flat.';
      if (route.skippedRooms.length && plan) {
        const names = route.skippedRooms.map((id) => {
          const r = plan.rooms.find((x) => x.id === id);
          return r ? roomDisplayName(r, job.roomNames) : id;
        });
        note = `${note ? note + ' ' : ''}Not reachable on foot with the current furniture, so not visited: ${names.join(', ')}.`;
      }
      anim = walkAnimator(route, (id) => plan?.rooms.find((r) => r.id === id)?.area_m2 ?? 10, roomName);
    } else {
      const entrance = findMainEntrance(index, design);
      if (!entrance) note = 'No main entrance door was found in the model, so the video starts with the whole flat.';
      anim = overviewAnimator(index.bounds, entrance);
    }
    if (cancelled()) throw new Error('cancelled');

    const W = job.width, H = job.height, fps = job.fps;
    encoder = await Mp4Encoder.create(W, H, fps);
    gl.setPixelRatio(1);
    gl.setSize(W, H, false);
    const cam = new THREE.PerspectiveCamera(60, W / H, 0.05, 300);
    const canvas2d = document.createElement('canvas');
    canvas2d.width = W;
    canvas2d.height = H;
    const ctx = canvas2d.getContext('2d')!;
    const total = Math.ceil(anim.duration * fps);
    const title = job.kind === 'walk' ? 'Walk-through from the main entrance' : 'Overall view of the flat';
    update({ status: 'recording', note });

    for (let i = 0; i < total; i++) {
      if (cancelled()) throw new Error('cancelled');
      const t = i / fps;
      const pose = anim.pose(t, 1 / fps);
      cam.fov = pose.fov;
      cam.aspect = W / H;
      cam.position.copy(pose.position);
      if (pose.target) cam.lookAt(pose.target);
      else cam.rotation.set(pose.pitch ?? 0, pose.yaw ?? 0, 0, 'YXZ');
      cam.updateProjectionMatrix();
      cam.updateMatrixWorld();
      gl.render(scene, cam);
      ctx.drawImage(gl.domElement, 0, 0, W, H);
      drawCaptions(ctx, W, H, t, anim.duration, job, title, pose.label ?? null);
      await encoder.add(canvas2d);
      if (i % 4 === 0) {
        update({ progress: (i + 1) / total });
        await sleep(0);
      }
    }
    update({ status: 'finishing', progress: 1 });
    const blob = await encoder.finish();
    encoder = null;
    const filename = `${slug(job.projectName)}_${job.kind === 'walk' ? 'walkthrough' : 'overview'}_${H}p.mp4`;
    const url = URL.createObjectURL(blob);
    update({ status: 'done', url, filename, seconds: Math.round(anim.duration), sizeMB: +(blob.size / 1048576).toFixed(1) });
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
  } catch (e) {
    encoder?.abort();
    const msg = (e as Error).message;
    if (useVideo.getState().job?.id === job.id) update(msg === 'cancelled' ? { status: 'cancelled' } : { status: 'error', error: msg });
  } finally {
    gl.setPixelRatio(prevRatio);
    const size = get().size;
    gl.setSize(size.width, size.height, false);
    get().setFrameloop('always');
  }
}

function drawCaptions(ctx: CanvasRenderingContext2D, W: number, H: number, t: number, duration: number, job: VideoJob, title: string, room: string | null) {
  const s = H / 1080;
  const font = (px: number, weight = 500) => `${weight} ${Math.round(px * s)}px Inter, "Segoe UI", system-ui, sans-serif`;
  const pill = (text: string, x: number, y: number, px: number, bg: string, fg: string, alignRight = false) => {
    ctx.font = font(px, 600);
    const w = ctx.measureText(text).width + 28 * s, h = px * s * 1.7;
    const x0 = alignRight ? x - w : x;
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.roundRect(x0, y - h, w, h, h / 2);
    ctx.fill();
    ctx.fillStyle = fg;
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x0 + 14 * s, y - h / 2);
  };

  // title card at the start
  const titleA = t < 3 ? 1 : t < 4 ? 4 - t : 0;
  if (titleA > 0) {
    ctx.save();
    ctx.globalAlpha = titleA;
    const g = ctx.createLinearGradient(0, H * 0.6, 0, H);
    g.addColorStop(0, 'rgba(20,18,16,0)');
    g.addColorStop(1, 'rgba(20,18,16,0.85)');
    ctx.fillStyle = g;
    ctx.fillRect(0, H * 0.6, W, H * 0.4);
    ctx.fillStyle = '#fff';
    ctx.textBaseline = 'alphabetic';
    ctx.font = font(58, 700);
    ctx.fillText(job.projectName, 70 * s, H - 150 * s);
    ctx.font = font(34, 500);
    ctx.fillText(title, 70 * s, H - 100 * s);
    ctx.font = font(22, 400);
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.fillText(`Visual preview${job.heightsAssumed ? ' - heights assumed, pending designer confirmation' : ''}. Not a construction drawing.`, 70 * s, H - 60 * s);
    ctx.restore();
  }

  // room name while walking
  if (room && titleA < 1) {
    ctx.save();
    ctx.globalAlpha = 1 - titleA;
    pill(room, 40 * s, H - 40 * s, 30, 'rgba(255,255,255,0.88)', '#1c1917');
    ctx.restore();
  }

  // small studio tag, and the demo warning on every frame
  ctx.save();
  ctx.globalAlpha = 0.85;
  pill('3D House Tour Studio - visual preview', W - 40 * s, H - 40 * s, 20, 'rgba(28,25,23,0.6)', '#fff', true);
  ctx.restore();
  if (job.isDemo) pill("DEMO APARTMENT (fictional)", 40 * s, 80 * s, 24, 'rgba(185,28,28,0.9)', '#fff');

  // closing fade
  const endA = t > duration - 1.2 ? Math.min(1, (t - (duration - 1.2)) / 1.2) : 0;
  if (endA > 0) {
    ctx.save();
    ctx.globalAlpha = endA * 0.9;
    ctx.fillStyle = '#1c1917';
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = endA;
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = font(52, 700);
    ctx.fillText(job.projectName, W / 2, H / 2 - 20 * s);
    ctx.font = font(26, 400);
    ctx.fillText('3D House Tour Studio', W / 2, H / 2 + 36 * s);
    ctx.restore();
  }
}
