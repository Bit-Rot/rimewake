import {
  BufferAttribute, BufferGeometry, Color, Group, Mesh, MeshBasicMaterial, OrthographicCamera,
  PlaneGeometry, Points, PointsMaterial, Scene, SRGBColorSpace, Texture, TextureLoader,
  Vector2, WebGLRenderer,
} from 'three';

interface Actor {
  mesh: Mesh<PlaneGeometry, MeshBasicMaterial>;
  element: HTMLElement;
  pulse: { start: number; kind: string } | null;
}

export class Stage {
  private renderer: WebGLRenderer | null = null;
  private scene = new Scene();
  private camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
  private loader = new TextureLoader();
  private textures = new Map<string, { texture: Texture; ready: Promise<Texture> }>();
  private plane = new PlaneGeometry(1, 1);
  private props = new Group();
  private actors = new Map<string, Actor>();
  private background: Mesh<PlaneGeometry, MeshBasicMaterial>;
  private ground: Mesh<PlaneGeometry, MeshBasicMaterial>;
  private snow: Points<BufferGeometry, PointsMaterial>;
  private positions = new Float32Array(3 * 140);
  private speeds = new Float32Array(140);
  private aim = new Vector2();
  private parallax = new Vector2();
  private current = '';
  private width = 1;
  private height = 1;
  private reduced = false;
  private dirty = true;
  private lastTime = 0;

  constructor(private canvas: HTMLCanvasElement) {
    this.camera.position.z = 30;
    this.scene.background = new Color('#11182a');
    this.background = new Mesh(this.plane, new MeshBasicMaterial({ color: '#adb9d2', depthWrite: false }));
    this.background.position.z = -4;
    this.background.renderOrder = -2;
    this.ground = new Mesh(this.plane, new MeshBasicMaterial({
      color: '#adb9d2', transparent: true, depthWrite: false,
    }));
    this.ground.position.z = -3;
    this.ground.renderOrder = -1;
    this.ground.visible = false;
    this.scene.add(this.background, this.ground, this.props);
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(this.positions, 3));
    this.snow = new Points(geometry, new PointsMaterial({
      color: '#d8f1ff', size: 2.3, sizeAttenuation: false,
      transparent: true, opacity: 0.55, depthWrite: false,
    }));
    this.snow.frustumCulled = false;
    this.snow.renderOrder = 5;
    this.scene.add(this.snow);
    try {
      this.renderer = new WebGLRenderer({ canvas, alpha: false, antialias: true });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
      canvas.addEventListener('webglcontextlost', (event) => {
        event.preventDefault();
        document.documentElement.classList.remove('webgl');
      });
      canvas.addEventListener('webglcontextrestored', () => {
        this.dirty = true;
        document.documentElement.classList.add('webgl');
      });
      window.addEventListener('resize', () => this.resize());
      window.addEventListener('pointermove', (event) => {
        this.aim.set(event.clientX / this.width - 0.5, event.clientY / this.height - 0.5);
      });
      this.resize();
      this.renderer.setAnimationLoop(this.draw);
    } catch {
      this.renderer = null;
    }
  }

  setReduced(reduced: boolean): void {
    this.reduced = reduced;
    this.dirty = true;
  }

  setBackdrop(url: string, ground?: string): void {
    if (this.current === url) return;
    this.current = url;
    document.documentElement.style.setProperty('--backdrop', 'url("' + url + '")');
    if (!this.renderer) return;
    const backdrop = this.texture(url).ready;
    const foreground = ground ? this.texture(ground).ready.catch(() => null) : null;
    void Promise.all([backdrop, foreground]).then(([wide, near]) => {
      if (this.current !== url) return;
      this.background.material.map = wide;
      this.background.material.needsUpdate = true;
      this.ground.material.map = near;
      this.ground.material.needsUpdate = true;
      this.ground.visible = Boolean(near);
      this.canvas.dataset.backdrop = url;
      this.dirty = true;
      document.documentElement.classList.add('webgl');
    }).catch(() => {
      if (this.current === url) document.documentElement.classList.remove('webgl');
    });
  }

  sync(root: HTMLElement): void {
    if (!this.renderer) return;
    this.dirty = true;
    void document.fonts.ready.then(() => { this.dirty = true; });
    const next = new Set<string>();
    for (const element of root.querySelectorAll<HTMLImageElement>('img[data-actor]')) {
      const id = element.dataset.actor!;
      next.add(id);
      const actor = this.actors.get(id);
      if (actor) {
        actor.element = element;
      } else {
        const mesh = new Mesh(this.plane, new MeshBasicMaterial({
          map: this.texture(element.src).texture, transparent: true, depthWrite: false,
        }));
        mesh.renderOrder = 2;
        this.props.add(mesh);
        this.actors.set(id, { mesh, element, pulse: null });
      }
    }
    for (const [id, actor] of this.actors) {
      if (next.has(id)) continue;
      this.props.remove(actor.mesh);
      actor.mesh.material.dispose();
      this.actors.delete(id);
    }
  }

  pulse(id: string, kind: string): void {
    if (this.reduced) return;
    const actor = this.actors.get(id);
    if (actor) actor.pulse = { start: performance.now(), kind };
  }

  private texture(url: string): { texture: Texture; ready: Promise<Texture> } {
    const cached = this.textures.get(url);
    if (cached) return cached;
    let texture!: Texture;
    const ready = new Promise<Texture>((resolve, reject) => {
      texture = this.loader.load(url, (loaded) => {
        this.dirty = true;
        resolve(loaded);
      }, undefined, reject);
    });
    void ready.catch(() => {});
    texture.colorSpace = SRGBColorSpace;
    const entry = { texture, ready };
    this.textures.set(url, entry);
    return entry;
  }

  private resize(): void {
    this.dirty = true;
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    Object.assign(this.camera, {
      left: -this.width / 2, right: this.width / 2, top: this.height / 2, bottom: -this.height / 2,
    });
    this.camera.updateProjectionMatrix();
    this.renderer?.setSize(this.width, this.height, false);
    for (let index = 0; index < this.speeds.length; index++) {
      this.positions[3 * index] = (Math.random() - 0.5) * this.width;
      this.positions[3 * index + 1] = (Math.random() - 0.5) * this.height;
      this.positions[3 * index + 2] = 3;
      this.speeds[index] = 12 + Math.random() * 42;
    }
  }

  private draw = (time: number): void => {
    const dt = this.lastTime ? Math.min((time - this.lastTime) / 1000, 0.05) : 0;
    this.lastTime = time;
    if (this.reduced && !this.dirty) return;
    this.dirty = false;
    if (this.reduced) this.parallax.set(0, 0);
    else this.parallax.lerp(this.aim, 1 - Math.pow(0.04, dt));
    const image = this.background.material.map?.image as HTMLImageElement | undefined;
    if (image?.width) {
      const scale = Math.max((this.width + 36) / image.width, (this.height + 36) / image.height);
      this.background.scale.set(image.width * scale, image.height * scale, 1);
      this.background.position.set(-this.parallax.x * 27, this.parallax.y * 22, -4);
      this.ground.scale.copy(this.background.scale);
      this.ground.position.set(-this.parallax.x * 46, this.parallax.y * 33, -3);
    }

    for (const [id, actor] of this.actors) {
      const { x, y, width, height } = actor.element.getBoundingClientRect();
      const elapsed = actor.pulse ? (time - actor.pulse.start) / 390 : 1;
      const strength = Math.max(0, Math.sin(Math.min(Math.max(elapsed, 0), 1) * Math.PI));
      const attack = actor.pulse?.kind === 'attack';
      const hit = actor.pulse?.kind === 'hit';
      const arrival = actor.pulse?.kind === 'spawn';
      const offset = this.reduced ? 0 : strength * (attack ? -37 : hit ? 13 : 0);
      const sway = this.reduced ? 0 : Math.sin(time / 860 + (Number(id.split('-').at(-1)) || 0)) * 2.4;
      actor.mesh.position.set(x + width / 2 - this.width / 2 + offset, this.height / 2 - y - height / 2 + sway, 1);
      const zoom = this.reduced ? 1 : 1 + strength * (arrival ? 0.09 : attack ? 0.08 : 0.025);
      const size = Math.min(width, height) * zoom;
      actor.mesh.scale.set(size, size, 1);
      actor.mesh.material.color.setRGB(1, 1 - (hit ? 0.55 * strength : 0), 1 - (hit ? 0.45 * strength : 0));
      actor.mesh.material.opacity = actor.pulse?.kind === 'death' ? Math.max(0, 1 - elapsed) : 1;
      if (elapsed >= 1 && actor.pulse?.kind !== 'death') actor.pulse = null;
    }
    this.snow.visible = !this.reduced;
    if (this.snow.visible) {
      for (let index = 0; index < this.speeds.length; index++) {
        this.positions[3 * index] -= dt * this.speeds[index] * 0.63;
        this.positions[3 * index + 1] -= dt * this.speeds[index];
        if (this.positions[3 * index] < -this.width / 2) this.positions[3 * index] += this.width;
        if (this.positions[3 * index + 1] < -this.height / 2) this.positions[3 * index + 1] += this.height;
      }
      this.snow.geometry.attributes.position.needsUpdate = true;
    }
    this.renderer?.render(this.scene, this.camera);
  };
}
