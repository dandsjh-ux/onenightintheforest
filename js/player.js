// First-person walker: look, move, tap-to-walk autopilot, collisions, footsteps.
import * as THREE from 'three';
import { groundY, inWater, streamS, streamW, BRIDGE_Z, BOUND_HARD, pathDist } from './terrain.js';
import { clamp } from './util.js';

export class Player {
  constructor(camera, world, audio) {
    this.cam = camera; this.world = world; this.audio = audio;
    this.pos = new THREE.Vector3(29, 0, 10.5);
    this.yaw = Math.PI / 2; this.pitch = -0.04;
    this.eye = 1.55; this.speed = 3.3; this.speedMul = 1;
    this.vel = new THREE.Vector3();
    this.auto = null; this.locked = false; this.view = null;
    this.bob = 0; this.stepAcc = 0; this.moving = false; this.droop = 0;
    camera.rotation.order = 'YXZ';
  }
  forward(v = new THREE.Vector3()) { return v.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)); }
  walkTo(x, z, stopDist = 0.5, onArrive = null) {
    this.auto = { x, z, stop: stopDist, onArrive, best: 1e9, stuck: 0 };
  }
  cancelAuto() { this.auto = null; }
  // smoothly turn the camera to look at a point (used by minigames / cut-scenes)
  faceTo(x, y, z, speed = 4) { this.view = { x, y, z, speed }; }
  place(x, z, yaw, pitch = 0) { this.pos.set(x, 0, z); this.yaw = yaw; this.pitch = pitch; this.auto = null; }
  surface() {
    const x = this.pos.x, z = this.pos.z;
    if (Math.abs(z - BRIDGE_Z) < 1.1 && streamS(x, z) < streamW(z) + 2.2) return 'wood';
    if (streamS(x, z) < streamW(z) + 2.2) return 'pebble';
    if (pathDist(x, z) < 1.4) return 'dirt';
    return Math.hypot(x, z) > 22 ? 'leaves' : 'grass';
  }
  update(dt, input, active) {
    // looking
    const [ldx, ldy] = input.takeLook();
    const ax = input.axis();
    if (active && !this.locked) {
      const sens = input.isTouch ? 0.0055 : 0.0038;
      this.yaw -= ldx * sens + ax.turn * dt * 2.2;
      this.pitch = clamp(this.pitch - ldy * sens, -1.25, 1.25);
    }
    if (this.view) {
      const v = this.view, dx = v.x - this.pos.x, dz = v.z - this.pos.z, dy = v.y - (this.pos.y + this.eye);
      const ty = Math.atan2(-dx, -dz), tp = Math.atan2(dy, Math.hypot(dx, dz));
      let d = ty - this.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
      const k = Math.min(1, dt * v.speed);
      this.yaw += d * k; this.pitch += (tp - this.pitch) * k;
      if (Math.abs(d) < 0.01 && Math.abs(tp - this.pitch) < 0.01 && !this.locked) this.view = null;
    }
    // moving
    let mx = 0, mz = 0;
    if (active && !this.locked) {
      if (Math.hypot(ax.x, ax.y) > 0.08) {
        this.auto = null; this.view = null;
        const f = this.forward(), r = new THREE.Vector3(-f.z, 0, f.x);
        mx = f.x * ax.y + r.x * ax.x; mz = f.z * ax.y + r.z * ax.x;
      } else if (this.auto) {
        const a = this.auto, dx = a.x - this.pos.x, dz = a.z - this.pos.z, d = Math.hypot(dx, dz);
        if (d <= a.stop) { const cb = a.onArrive; this.auto = null; if (cb) cb(); }
        else {
          mx = dx / d; mz = dz / d;
          const ty = Math.atan2(-dx, -dz); let dd = ty - this.yaw; dd = Math.atan2(Math.sin(dd), Math.cos(dd));
          this.yaw += dd * Math.min(1, dt * 3);
          if (d < a.best - 0.05) { a.best = d; a.stuck = 0; } else if ((a.stuck += dt) > 1.2) this.auto = null;
          const slow = clamp(d / 1.2, 0.35, 1); mx *= slow; mz *= slow;
        }
      }
    }
    const sp = this.speed * this.speedMul;
    this.vel.x += (mx * sp - this.vel.x) * Math.min(1, dt * 10);
    this.vel.z += (mz * sp - this.vel.z) * Math.min(1, dt * 10);
    const ox = this.pos.x, oz = this.pos.z;
    let nx = ox + this.vel.x * dt, nz = oz + this.vel.z * dt;
    // the stream blocks you except on the bridge
    if (inWater(nx, nz)) { if (!inWater(nx, oz)) nz = oz; else if (!inWater(ox, nz)) nx = ox; else { nx = ox; nz = oz; } }
    this.pos.x = nx; this.pos.z = nz;
    this.world.col.resolve(this.pos, 0.35);
    if (inWater(this.pos.x, this.pos.z)) { this.pos.x = ox; this.pos.z = oz; }
    const r = Math.hypot(this.pos.x, this.pos.z);
    if (r > BOUND_HARD) { this.pos.x *= BOUND_HARD / r; this.pos.z *= BOUND_HARD / r; }
    const moved = Math.hypot(this.pos.x - ox, this.pos.z - oz);
    this.moving = moved / Math.max(dt, 1e-3) > 0.4;
    // footsteps and head bob
    if (this.moving) {
      this.stepAcc += moved; this.bob += moved * 4.2;
      if (this.stepAcc > 0.78) { this.stepAcc = 0; this.audio.step(this.surface()); }
    }
    const gy = groundY(this.pos.x, this.pos.z);
    this.pos.y += (gy - this.pos.y) * Math.min(1, dt * 12);
    const bobY = Math.sin(this.bob) * 0.035 * Math.min(1, this.vel.length() / 2);
    this.cam.position.set(this.pos.x, this.pos.y + this.eye + bobY - this.droop * 0.15, this.pos.z);
    this.cam.rotation.set(this.pitch - this.droop * 0.12, this.yaw, Math.sin(this.bob * 0.5) * 0.004);
  }
}
