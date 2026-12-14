import { useCallback, useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import './PoolroomsGame.css'

const WALK_SPEED = 4.1
const SPRINT_SPEED = 6.2
const GRAVITY = 18
const EYE_HEIGHT = 1.62
const WATER_Y = 0.035
const ROOM_ZONES = [
  { x: 0, z: -1, w: 12, d: 10 },
  { x: 0, z: -20.2, w: 13, d: 10.4 },
  { x: 0, z: -36, w: 12, d: 9 },
]
const SAFE_FLOORS = [
  { x: 0, z: 8, w: 20, d: 8 },
  { x: 0, z: -10.5, w: 6.5, d: 5 },
  { x: 0, z: -14.2, w: 20, d: 2.4 },
  { x: -8.25, z: -20, w: 3.5, d: 11 },
  { x: 8.25, z: -20, w: 3.5, d: 11 },
  { x: 0, z: -27.8, w: 20, d: 2.4 },
  { x: 0, z: -30.5, w: 6.5, d: 5.5 },
  { x: -8.25, z: -36, w: 3.5, d: 9 },
  { x: 8.25, z: -36, w: 3.5, d: 9 },
  { x: 0, z: -43.7, w: 20, d: 5.4 },
]
const ROUTE_BLOCKS = [
  [-4.3, 0.34, 3.2], [-2.2, 0.48, 1.0], [0.2, 0.3, -0.8], [2.8, 0.62, -2.7],
  [2.3, 0.38, -5.0], [-0.3, 0.58, -6.9], [-3.6, 0.4, -8.2],
  [-4.7, 0.38, -15.4], [-2.5, 0.62, -17.5], [0.3, 0.36, -19.2],
  [3.2, 0.68, -21.2], [4.6, 0.38, -23.8], [2.1, 0.62, -26.0], [-1.4, 0.42, -27.2],
  [-4.2, 0.36, -32.1], [-1.9, 0.62, -33.7], [1.0, 0.4, -35.2],
  [3.7, 0.68, -37.0], [2.1, 0.4, -39.1], [-0.4, 0.6, -40.8],
]

const inRect = (x, z, rect, padding = 0) => (
  Math.abs(x - rect.x) <= rect.w / 2 - padding &&
  Math.abs(z - rect.z) <= rect.d / 2 - padding
)

function createSurfaceTexture(kind) {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 256
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Unable to create Poolrooms surface textures.')

  const isFloor = kind === 'floor'
  ctx.fillStyle = isFloor ? '#647477' : '#58696b'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  const cells = isFloor ? 4 : 5
  const cellWidth = canvas.width / cells
  const cellHeight = canvas.height / cells
  for (let y = 0; y < cells; y++) {
    for (let x = 0; x < cells; x++) {
      const shade = Math.floor(Math.random() * 12)
      const base = isFloor ? [194, 207, 201] : [177, 194, 190]
      const tint = `rgb(${base.map(channel => Math.max(0, channel - shade)).join(',')})`
      ctx.fillStyle = tint
      ctx.fillRect(x * cellWidth + 2, y * cellHeight + 2, cellWidth - 4, cellHeight - 4)
      ctx.fillStyle = 'rgba(255,255,255,.085)'
      ctx.fillRect(x * cellWidth + 3, y * cellHeight + 3, cellWidth - 6, 2)
      ctx.fillStyle = 'rgba(20,35,38,.07)'
      ctx.fillRect(x * cellWidth + 3, (y + 1) * cellHeight - 5, cellWidth - 6, 2)
    }
  }
  for (let index = 0; index < 1300; index++) {
    const alpha = Math.random() * (isFloor ? 0.045 : 0.065)
    ctx.fillStyle = Math.random() > 0.5
      ? `rgba(255,255,255,${alpha})`
      : `rgba(20,31,34,${alpha})`
    ctx.fillRect(Math.random() * canvas.width, Math.random() * canvas.height, 1 + Math.random() * 3, 1 + Math.random() * 2)
  }

  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  texture.anisotropy = 4
  return texture
}

function createAudio() {
  const AudioContext = window.AudioContext || window.webkitAudioContext
  if (!AudioContext) return null
  const context = new AudioContext()
  const master = context.createGain()
  const delay = context.createDelay(0.8)
  const feedback = context.createGain()
  const wet = context.createGain()
  master.gain.value = 0.35
  delay.delayTime.value = 0.26
  feedback.gain.value = 0.2
  wet.gain.value = 0.22
  master.connect(context.destination)
  master.connect(delay)
  delay.connect(feedback)
  feedback.connect(delay)
  delay.connect(wet)
  wet.connect(context.destination)

  const noiseBuffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate)
  const samples = noiseBuffer.getChannelData(0)
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
  const noise = context.createBufferSource()
  noise.buffer = noiseBuffer
  noise.loop = true
  const lowpass = context.createBiquadFilter()
  const droneGain = context.createGain()
  lowpass.type = 'lowpass'
  lowpass.frequency.value = 180
  droneGain.gain.value = 0.055
  noise.connect(lowpass)
  lowpass.connect(droneGain)
  droneGain.connect(master)
  noise.start()

  const playTone = (frequency, duration, volume, type = 'sine') => {
    const oscillator = context.createOscillator()
    const gain = context.createGain()
    oscillator.type = type
    oscillator.frequency.setValueAtTime(frequency, context.currentTime)
    gain.gain.setValueAtTime(volume, context.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + duration)
    oscillator.connect(gain)
    gain.connect(master)
    oscillator.start()
    oscillator.stop(context.currentTime + duration)
  }
  const playSplash = () => {
    const source = context.createBufferSource()
    const filter = context.createBiquadFilter()
    const gain = context.createGain()
    source.buffer = noiseBuffer
    filter.type = 'lowpass'
    filter.frequency.value = 850
    gain.gain.setValueAtTime(0.24, context.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.65)
    source.connect(filter)
    filter.connect(gain)
    gain.connect(master)
    source.start()
    source.stop(context.currentTime + 0.65)
  }
  return {
    context,
    setVolume: value => { master.gain.value = value * 0.55 },
    footstep: () => playTone(64 + Math.random() * 28, 0.09, 0.07, 'triangle'),
    monsterFootstep: () => playTone(42 + Math.random() * 9, 0.18, 0.16, 'triangle'),
    splash: playSplash,
    pebble: () => playTone(420, 0.14, 0.07, 'sine'),
    jumpscare: () => { playTone(68, 1.2, 0.55, 'sawtooth'); playTone(46, 1.4, 0.44, 'square') },
    close: () => { noise.stop(); context.close() },
  }
}

function buildMonster() {
  const group = new THREE.Group()
  const skin = new THREE.MeshStandardMaterial({ color: 0x121617, roughness: 0.48, metalness: 0.18 })
  const shadowSkin = new THREE.MeshStandardMaterial({ color: 0x070b0d, roughness: 0.62 })
  const innerPetal = new THREE.MeshStandardMaterial({ color: 0x381c28, roughness: 0.52, side: THREE.DoubleSide })
  const eyeMaterial = new THREE.MeshBasicMaterial({ color: 0xff293a })
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 1.25, 4, 8), skin)
  body.position.y = 1.42
  group.add(body)
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.33, 12, 10), shadowSkin)
  head.scale.set(0.82, 0.88, 0.72)
  head.position.y = 2.38
  group.add(head)
  const jaw = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.38, 7), skin)
  jaw.rotation.x = Math.PI
  jaw.position.set(0, 2.15, -0.02)
  group.add(jaw)
  const petals = []
  for (let index = 0; index < 7; index++) {
    const angle = (index / 7) * Math.PI * 2
    const petal = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.78, 6), index % 2 ? innerPetal : skin)
    petal.position.set(Math.sin(angle) * 0.29, 2.72, Math.cos(angle) * 0.29)
    petal.rotation.z = Math.cos(angle) * 0.58
    petal.rotation.x = Math.sin(angle) * 0.58
    group.add(petal)
    petals.push(petal)
  }
  const limbs = []
  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 1.12, 3, 6), skin)
    arm.position.set(side * 0.38, 1.28, 0.02)
    arm.rotation.z = side * -0.16
    group.add(arm)
    limbs.push(arm)
    const hand = new THREE.Group()
    hand.position.set(side * 0.42, 0.62, 0.03)
    group.add(hand)
    for (let finger = 0; finger < 4; finger++) {
      const claw = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.3, 5), shadowSkin)
      claw.position.set((finger - 1.5) * 0.07, -0.11, -0.025)
      claw.rotation.x = -0.35
      hand.add(claw)
    }
    limbs.push(hand)
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.105, 0.82, 3, 6), shadowSkin)
    leg.position.set(side * 0.14, 0.42, 0.02)
    group.add(leg)
    limbs.push(leg)
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 6), eyeMaterial)
    eye.position.set(side * 0.115, 2.4, -0.275)
    group.add(eye)
  }
  return { group, limbs, petals }
}

function PoolroomsGame() {
  const canvasRef = useRef(null)
  const gameRef = useRef(null)
  const [screen, setScreen] = useState('menu')
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [pebbleCount, setPebbleCount] = useState(0)
  const [range, setRange] = useState(10)
  const [message, setMessage] = useState('')
  const [volume, setVolume] = useState(0.65)
  const [sensitivity, setSensitivity] = useState(0.002)
  const [hasPebble, setHasPebble] = useState(false)
  const screenRef = useRef('menu')
  const settingsRef = useRef({ volume, sensitivity })
  const messageTimerRef = useRef(0)
  const setScreenNow = useCallback(next => {
    screenRef.current = next
    setScreen(next)
  }, [])

  useEffect(() => { settingsRef.current = { volume, sensitivity } }, [volume, sensitivity])

  const startGame = useCallback(() => {
    const game = gameRef.current
    if (!game) return
    game.reset()
    game.audio?.context.resume()
    game.canvas.requestPointerLock?.()
    setScreenNow('playing')
    window.clearTimeout(messageTimerRef.current)
    setMessage('Find your footing. Don’t stay in the water.')
    messageTimerRef.current = window.setTimeout(() => setMessage(''), 2800)
  }, [setScreenNow])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return undefined

    let disposed = false
    let frameId = 0
    let footstepTime = 0
    let monsterFootstepTime = 0
    let lastRangeUpdate = 0
    let fallbackPointer = null
    const keys = new Set()
    const scene = new THREE.Scene()
    scene.background = new THREE.Color(0x14252a)
    scene.fog = new THREE.FogExp2(0x14252a, 0.021)
    const camera = new THREE.PerspectiveCamera(76, 1, 0.08, 120)
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.7))
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFShadowMap
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.15
    scene.add(new THREE.HemisphereLight(0xd0f3f0, 0x172327, 1.2))
    const ambient = new THREE.AmbientLight(0x678b90, 0.31)
    scene.add(ambient)
    const fillLight = new THREE.DirectionalLight(0xc9f0e9, 1.1)
    fillLight.position.set(-5, 12, 8)
    scene.add(fillLight)

    const tileTexture = createSurfaceTexture('floor')
    const wallTexture = createSurfaceTexture('wall')
    const tileMaterial = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: tileTexture,
      bumpMap: tileTexture,
      bumpScale: 0.035,
      roughness: 0.25,
      metalness: 0.06,
    })
    const wallMaterial = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: wallTexture,
      bumpMap: wallTexture,
      bumpScale: 0.055,
      roughness: 0.68,
    })
    const ceilingMaterial = new THREE.MeshStandardMaterial({ color: 0x727d7b, roughness: 0.82 })
    const groutMaterial = new THREE.MeshStandardMaterial({ color: 0x56696b, roughness: 0.8 })
    const platformMaterial = new THREE.MeshStandardMaterial({ color: 0xe1e8df, roughness: 0.27, metalness: 0.08 })
    const lightMaterial = new THREE.MeshStandardMaterial({ color: 0xe5ffff, emissive: 0x9deaff, emissiveIntensity: 2.3 })
    const wallColliders = []
    const platformRects = []
    const waterObjects = []
    const ripples = []
    const droplets = []
    const pebbles = []
    const projectiles = []
    const lights = []
    let previousFrameTime = performance.now()
    const raycaster = new THREE.Raycaster()
    const cameraDirection = new THREE.Vector3()
    const moveDirection = new THREE.Vector3()
    const forwardDirection = new THREE.Vector3()
    const rightDirection = new THREE.Vector3()
    const player = {
      position: new THREE.Vector3(0, 0, 8),
      velocityY: 0,
      yaw: 0,
      pitch: 0,
      grounded: true,
      inWater: false,
      waterSplashMade: false,
      lastSafe: new THREE.Vector3(0, 0, 8),
      bob: 0,
    }
    const monster = buildMonster()
    scene.add(monster.group)
    const monsterState = {
      mode: 'patrol',
      patrolIndex: 0,
      target: new THREE.Vector3(-8, 0, -5),
      investigateUntil: 0,
      walkPhase: 0,
      lastSplash: 0,
    }

    const addBox = (x, y, z, width, height, depth, material, options = {}) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material)
      mesh.position.set(x, y, z)
      mesh.receiveShadow = true
      mesh.castShadow = options.castShadow !== false
      scene.add(mesh)
      if (options.collider || material === wallMaterial) wallColliders.push({ x, z, w: width, d: depth })
      return mesh
    }
    const addSafeFloor = area => {
      addBox(area.x, -0.12, area.z, area.w, 0.24, area.d, tileMaterial, { castShadow: false })
      const tileHighlight = new THREE.Mesh(
        new THREE.PlaneGeometry(area.w, area.d),
        new THREE.MeshBasicMaterial({ color: 0x9be2df, transparent: true, opacity: 0.035, side: THREE.DoubleSide }),
      )
      tileHighlight.rotation.x = -Math.PI / 2
      tileHighlight.position.set(area.x, 0.004, area.z)
      scene.add(tileHighlight)
      for (let x = area.x - area.w / 2 + 0.5; x < area.x + area.w / 2; x += 2) {
        const seam = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.012, area.d - 0.1), groutMaterial)
        seam.position.set(x, 0.006, area.z)
        scene.add(seam)
      }
      for (let z = area.z - area.d / 2 + 0.5; z < area.z + area.d / 2; z += 2) {
        const seam = new THREE.Mesh(new THREE.BoxGeometry(area.w - 0.1, 0.012, 0.018), groutMaterial)
        seam.position.set(area.x, 0.006, z)
        scene.add(seam)
      }
    }
    const addLight = (x, z, width = 3.2) => {
      const housing = new THREE.Mesh(
        new THREE.BoxGeometry(width + 0.28, 0.12, 0.78),
        new THREE.MeshStandardMaterial({ color: 0x3f5152, roughness: 0.52, metalness: 0.34 }),
      )
      housing.position.set(x, 6.78, z)
      scene.add(housing)
      const fixture = new THREE.Mesh(new THREE.BoxGeometry(width, 0.045, 0.46), lightMaterial)
      fixture.position.set(x, 6.69, z)
      scene.add(fixture)
      const glow = new THREE.Mesh(
        new THREE.PlaneGeometry(width * 1.6, 2.8),
        new THREE.MeshBasicMaterial({
          color: 0x8beaff,
          transparent: true,
          opacity: 0.075,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      )
      glow.rotation.x = -Math.PI / 2
      glow.position.set(x, 6.55, z)
      scene.add(glow)
      const light = new THREE.PointLight(0xb7f3ff, 48, 16, 1.7)
      light.position.set(x, 6.4, z)
      light.castShadow = lights.length < 5
      if (light.castShadow) {
        light.shadow.mapSize.set(512, 512)
        light.shadow.bias = -0.0005
        light.shadow.radius = 3
      }
      scene.add(light)
      lights.push(light)
    }

    for (const area of SAFE_FLOORS) addSafeFloor(area)

    for (const pool of ROOM_ZONES) {
      const geometry = new THREE.PlaneGeometry(pool.w, pool.d, 48, 40)
      const water = new THREE.ShaderMaterial({
        uniforms: { uTime: { value: 0 }, uTint: { value: new THREE.Color(0x127c9b) } },
        vertexShader: `
          varying vec2 vUv;
          varying vec3 vWorld;
          uniform float uTime;
          void main() {
            vUv = uv;
            vec3 p = position;
            p.z += sin(p.x * 1.4 + uTime * 0.75) * 0.035 + cos(p.y * 1.9 - uTime) * 0.025;
            vec4 world = modelMatrix * vec4(p, 1.0);
            vWorld = world.xyz;
            gl_Position = projectionMatrix * viewMatrix * world;
          }`,
        fragmentShader: `
          varying vec2 vUv;
          varying vec3 vWorld;
          uniform float uTime;
          uniform vec3 uTint;
          void main() {
              float waveA = sin(vWorld.x * 1.7 + uTime * 0.7) * cos(vWorld.z * 1.3 - uTime * 0.55);
              float waveB = sin((vWorld.x + vWorld.z) * 2.6 - uTime * 0.9);
              float wave = waveA * 0.68 + waveB * 0.32;
              float causticLine = sin(vWorld.x * 2.7 + sin(vWorld.z * 1.8 + uTime) * 1.4 + uTime * 0.65);
              float caustic = pow(max(0.0, causticLine), 12.0);
              vec3 normal = normalize(vec3(
                -cos(vWorld.x * 1.7 + uTime * 0.7) * 0.12,
                1.0,
                sin(vWorld.z * 1.3 - uTime * 0.55) * 0.12
              ));
              vec3 viewDirection = normalize(cameraPosition - vWorld);
              float fresnel = pow(1.0 - max(dot(normal, viewDirection), 0.0), 3.0);
              float reflection = pow(max(dot(reflect(-viewDirection, normal), normalize(vec3(-0.2, 0.9, 0.3))), 0.0), 20.0);
              float edge = min(min(vUv.x, 1.0-vUv.x), min(vUv.y, 1.0-vUv.y));
              vec3 color = uTint + vec3(0.045, 0.10, 0.13) * wave;
              color += vec3(0.30, 0.42, 0.36) * caustic;
              color += vec3(0.28, 0.52, 0.57) * fresnel * 0.55;
              color += vec3(0.34, 0.58, 0.62) * reflection * 0.42;
              color = mix(vec3(0.025, 0.085, 0.105), color, smoothstep(0.0, 0.12, edge));
              gl_FragColor = vec4(color, 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
        side: THREE.DoubleSide,
      })
      const surface = new THREE.Mesh(geometry, water)
      surface.rotation.x = -Math.PI / 2
      surface.position.set(pool.x, WATER_Y, pool.z)
      surface.receiveShadow = true
      scene.add(surface)
      waterObjects.push({ mesh: surface, material: water, rect: pool })
      for (let edge = -1; edge <= 1; edge += 2) {
        addBox(pool.x + edge * (pool.w / 2 + 0.22), 0.05, pool.z, 0.44, 0.18, pool.d + 0.44, platformMaterial, { castShadow: false })
        addBox(pool.x, 0.05, pool.z + edge * (pool.d / 2 + 0.22), pool.w + 0.44, 0.18, 0.44, platformMaterial, { castShadow: false })
      }
    }

    for (const [x, y, z] of ROUTE_BLOCKS) {
      const block = addBox(x, y / 2, z, 1.55, y, 1.55, platformMaterial)
      block.userData.routeBlock = true
      platformRects.push({ x, z, w: 1.55, d: 1.55, top: y })
      const side = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.07, 1.58), new THREE.MeshStandardMaterial({ color: 0x426b70, emissive: 0x16353b, emissiveIntensity: 0.42 }))
      side.position.set(x, y - 0.045, z)
      scene.add(side)
    }

    for (const [z, openingWidth] of [[-8.8, 6.3], [-28.8, 6.3]]) {
      addBox(-7.3, 3.5, z, 8.9, 7, 0.42, wallMaterial, { collider: true })
      addBox(7.3, 3.5, z, 8.9, 7, 0.42, wallMaterial, { collider: true })
      addBox(-10.9, 3.5, z, 1.2, 7, 0.42, wallMaterial)
      addBox(10.9, 3.5, z, 1.2, 7, 0.42, wallMaterial)
      if (openingWidth < 6) continue
    }
    addBox(0, 3.5, -46.6, 23, 7, 0.6, wallMaterial, { collider: true })
    addBox(-11.6, 3.5, -19, 0.5, 7, 56, wallMaterial, { collider: true })
    addBox(11.6, 3.5, -19, 0.5, 7, 56, wallMaterial, { collider: true })
    addBox(0, 7.08, -19, 23, 0.25, 56, ceilingMaterial, { castShadow: false })
    for (let z = 7; z >= -45; z -= 4) {
      addBox(0, 6.91, z, 22.7, 0.035, 0.055, groutMaterial, { castShadow: false })
    }

    const pillarPositions = [[-9.4, 1, 0], [9.4, 1, 0], [-9.4, -18.2, -3.2], [9.4, -18.2, -3.2], [-9.4, -35.2, 2.5], [9.4, -35.2, 2.5]]
    for (const [x, z] of pillarPositions) {
      addBox(x, 3.2, z, 0.88, 6.4, 0.88, wallMaterial, { collider: true })
      addBox(x, 0.02, z, 1.08, 0.18, 1.08, platformMaterial, { castShadow: false })
      addBox(x, 0.36, z, 0.91, 0.055, 0.91, groutMaterial, { castShadow: false })
    }
    for (const [x, z] of [
      [-5, 4.9], [3.5, 4.9], [-4, -10.5], [4, -10.5], [-5, -14.2], [5, -14.2],
      [-4.2, -20.1], [4.2, -20.1], [-4, -30.4], [4, -30.4], [-4.5, -36], [4.5, -36], [0, -43.4],
    ]) addLight(x, z)

    const pebbleGeometry = new THREE.DodecahedronGeometry(0.16, 1)
    const pebbleMaterial = new THREE.MeshStandardMaterial({ color: 0x9aa9a2, roughness: 0.76, metalness: 0.12 })
    const spawnPoints = [
      [-1.2, 8], [7, 8], [-8.2, -10.4], [8.2, -10.4],
      [-9.2, -18], [9.2, -22], [-7.7, -30.5], [7.6, -30.5],
      [-9.2, -36.5], [9.2, -35.5], [-5, -43.5], [5.4, -43.5],
    ]
    const pebbleSpawns = [
      ...spawnPoints.slice(0, 2),
      ...spawnPoints.slice(2).sort(() => Math.random() - 0.5).slice(0, 7),
    ]
    for (const [x, z] of pebbleSpawns) {
      const pebble = new THREE.Mesh(pebbleGeometry, pebbleMaterial)
      pebble.position.set(x, 0.2, z)
      pebble.castShadow = true
      scene.add(pebble)
      pebbles.push({ mesh: pebble, active: true, phase: Math.random() * Math.PI * 2 })
    }

    const dots = []
    const dotMaterial = new THREE.MeshBasicMaterial({ color: 0xd8ffff, transparent: true, opacity: 0.82 })
    const dotGeometry = new THREE.SphereGeometry(0.035, 6, 6)
    for (let index = 0; index < 22; index++) {
      const dot = new THREE.Mesh(dotGeometry, dotMaterial)
      scene.add(dot)
      dots.push(dot)
    }
    const endpoint = new THREE.Mesh(
      new THREE.RingGeometry(0.22, 0.32, 24),
      new THREE.MeshBasicMaterial({ color: 0xffcf82, side: THREE.DoubleSide, transparent: true, opacity: 0.85 }),
    )
    endpoint.rotation.x = -Math.PI / 2
    scene.add(endpoint)

    const monsterPatrol = [
      new THREE.Vector3(-8, 0, -5), new THREE.Vector3(-8.2, 0, -19),
      new THREE.Vector3(8.2, 0, -22), new THREE.Vector3(8, 0, -36),
      new THREE.Vector3(-8, 0, -38), new THREE.Vector3(-8, 0, -11),
    ]
    monster.group.position.copy(monsterPatrol[0])

    const audio = createAudio()
    audio?.setVolume(settingsRef.current.volume)
    gameRef.current = {
      canvas,
      scene,
      renderer,
      camera,
      player,
      monster,
      monsterState,
      monsterPatrol,
      platformRects,
      wallColliders,
      waterObjects,
      pebbles,
      dots,
      endpoint,
      projectiles,
      ripples,
      droplets,
      audio,
      reset: () => {
        window.clearTimeout(messageTimerRef.current)
        player.position.set(0, 0, 8)
        player.velocityY = 0
        player.yaw = 0
        player.pitch = 0
        player.grounded = true
        player.inWater = false
        player.waterSplashMade = false
        player.lastSafe.set(0, 0, 8)
        monsterState.mode = 'patrol'
        monsterState.patrolIndex = 0
        monsterState.target.copy(monsterPatrol[0])
        monsterState.investigateUntil = 0
        monster.group.position.copy(monsterPatrol[0])
        pebbleCountRef.current = 0
        hasPebbleRef.current = false
        for (const pebble of pebbles) {
          pebble.active = true
          pebble.mesh.visible = true
        }
        for (const projectile of projectiles.splice(0)) scene.remove(projectile.mesh)
        for (const ripple of ripples.splice(0)) scene.remove(ripple.mesh)
        for (const drop of droplets.splice(0)) scene.remove(drop.mesh)
        setPebbleCount(0)
        setHasPebble(false)
        camera.position.set(0, EYE_HEIGHT, 8)
        camera.rotation.set(0, 0, 0)
      },
    }

    const resize = () => {
      const rect = canvas.getBoundingClientRect()
      if (!rect.width || !rect.height) return
      camera.aspect = rect.width / rect.height
      camera.updateProjectionMatrix()
      renderer.setSize(rect.width, rect.height, false)
    }
    const resizeObserver = new ResizeObserver(resize)
    resizeObserver.observe(canvas)
    resize()

    const addMessage = text => {
      setMessage(text)
      window.clearTimeout(messageTimerRef.current)
      messageTimerRef.current = window.setTimeout(() => setMessage(''), 2300)
    }
    const playSplash = (x, z, investigate = true) => {
      const ringMaterial = new THREE.MeshBasicMaterial({ color: 0xc1f7f2, transparent: true, opacity: 0.75, side: THREE.DoubleSide })
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.16, 0.2, 24), ringMaterial)
      ring.rotation.x = -Math.PI / 2
      ring.position.set(x, WATER_Y + 0.02, z)
      scene.add(ring)
      ripples.push({ mesh: ring, age: 0 })
      for (let index = 0; index < 8; index++) {
        const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.045 + Math.random() * 0.035, 5, 5), new THREE.MeshBasicMaterial({ color: 0xc4f4f4, transparent: true }))
        mesh.position.set(x, WATER_Y + 0.08, z)
        scene.add(mesh)
        const angle = Math.random() * Math.PI * 2
        droplets.push({ mesh, velocity: new THREE.Vector3(Math.cos(angle) * (0.7 + Math.random()), 1.3 + Math.random() * 1.5, Math.sin(angle) * (0.7 + Math.random())) })
      }
      audio?.splash()
      if (investigate && monsterState.mode !== 'chase') {
        monsterState.mode = 'investigate'
        monsterState.target.set(x, 0, z)
        monsterState.investigateUntil = performance.now() + 2600
        monsterState.lastSplash = performance.now()
      }
    }
    const floorTopAt = (x, z) => {
      if (SAFE_FLOORS.some(area => inRect(x, z, area, 0.2))) return 0
      for (const rect of platformRects) {
        if (inRect(x, z, rect, 0.08)) return rect.top
      }
      return null
    }
    const isInWater = (x, z) => ROOM_ZONES.some(pool => inRect(x, z, pool, -0.05))
    const isBlocked = (x, z) => wallColliders.some(wall => {
      const nearestX = THREE.MathUtils.clamp(x, wall.x - wall.w / 2, wall.x + wall.w / 2)
      const nearestZ = THREE.MathUtils.clamp(z, wall.z - wall.d / 2, wall.z + wall.d / 2)
      return (x - nearestX) ** 2 + (z - nearestZ) ** 2 < 0.34 ** 2
    })
    const throwPath = () => {
      camera.getWorldDirection(cameraDirection)
      const start = camera.position.clone().add(cameraDirection.clone().multiplyScalar(0.48))
      const g = 9.8
      const horizontal = Math.max(0.12, Math.hypot(cameraDirection.x, cameraDirection.z))
      const flightTime = Math.sqrt(2 * Math.max(0.1, start.y - WATER_Y + (cameraDirection.y / horizontal) * rangeRef.current) / g)
      const speed = rangeRef.current / (horizontal * flightTime)
      const velocity = cameraDirection.clone().multiplyScalar(speed)
      return { start, velocity, time: flightTime, end: start.clone().addScaledVector(velocity, flightTime).add(new THREE.Vector3(0, -0.5 * g * flightTime * flightTime, 0)) }
    }
    const pickPebble = () => {
      if (pebbleCountRef.current >= 5) return addMessage('Your pockets are full.')
      let nearest = null
      let nearestDistance = 1.8
      for (const pebble of pebbles) {
        if (!pebble.active) continue
        const distance = Math.hypot(player.position.x - pebble.mesh.position.x, player.position.z - pebble.mesh.position.z)
        if (distance < nearestDistance) { nearest = pebble; nearestDistance = distance }
      }
      if (!nearest) return addMessage('No pebble within reach.')
      nearest.active = false
      nearest.mesh.visible = false
      pebbleCountRef.current++
      hasPebbleRef.current = true
      setPebbleCount(pebbleCountRef.current)
      setHasPebble(true)
      audio?.pebble()
      addMessage('Pebble pocketed. Left-click to throw.')
    }
    const throwPebble = () => {
      if (pebbleCountRef.current <= 0) return
      const path = throwPath()
      const mesh = new THREE.Mesh(pebbleGeometry, pebbleMaterial)
      mesh.position.copy(path.start)
      mesh.castShadow = true
      scene.add(mesh)
      projectiles.push({ mesh, start: path.start, velocity: path.velocity, age: 0, duration: path.time, end: path.end })
      pebbleCountRef.current--
      hasPebbleRef.current = pebbleCountRef.current > 0
      setPebbleCount(pebbleCountRef.current)
      setHasPebble(hasPebbleRef.current)
      audio?.pebble()
      addMessage('Pebble away. Listen for the splash.')
    }

    const pointerMove = event => {
      if (screenRef.current !== 'playing') return
      let movementX = event.movementX
      let movementY = event.movementY
      if (document.pointerLockElement !== canvas) {
        if (!fallbackPointer) return
        movementX = event.clientX - fallbackPointer.x
        movementY = event.clientY - fallbackPointer.y
        fallbackPointer = { x: event.clientX, y: event.clientY }
      }
      const sensitivityValue = settingsRef.current.sensitivity
      player.yaw -= movementX * sensitivityValue
      player.pitch = THREE.MathUtils.clamp(player.pitch - movementY * sensitivityValue, -1.2, 1.2)
    }
    const pointerLockChange = () => {
      if (document.pointerLockElement !== canvas && screenRef.current === 'playing') setScreenNow('paused')
      if (document.pointerLockElement === canvas && screenRef.current === 'paused') setScreenNow('playing')
    }
    const keyDown = event => {
      const key = event.key.toLowerCase()
      if (['w', 'a', 's', 'd', ' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) event.preventDefault()
      if (event.repeat) return
      keys.add(key)
      if (key === 'e' && screenRef.current === 'playing') pickPebble()
      if ((key === 'escape' || key === 'p') && screenRef.current === 'playing') {
        clearKeys()
        document.exitPointerLock?.()
        setScreenNow('paused')
      }
    }
    const keyUp = event => keys.delete(event.key.toLowerCase())
    const clearKeys = () => keys.clear()
    const mouseDown = event => {
      if (event.button !== 0 || screenRef.current !== 'playing') return
      event.preventDefault()
      if (document.pointerLockElement !== canvas) {
        canvas.requestPointerLock?.()
        if (!hasPebbleRef.current) return
      }
      throwPebble()
    }
    const pointerDown = event => {
      if (document.pointerLockElement === canvas || screenRef.current !== 'playing') return
      if (event.button !== 2) return
      event.preventDefault()
      fallbackPointer = { x: event.clientX, y: event.clientY }
      canvas.setPointerCapture?.(event.pointerId)
      canvas.requestPointerLock?.()
    }
    const pointerUp = () => { fallbackPointer = null }
    const contextMenu = event => event.preventDefault()
    const blur = () => clearKeys()
    window.addEventListener('mousemove', pointerMove)
    document.addEventListener('pointerlockchange', pointerLockChange)
    window.addEventListener('keydown', keyDown)
    window.addEventListener('keyup', keyUp)
    window.addEventListener('blur', blur)
    canvas.addEventListener('mousedown', mouseDown)
    canvas.addEventListener('pointerdown', pointerDown)
    canvas.addEventListener('pointerup', pointerUp)
    canvas.addEventListener('pointercancel', pointerUp)
    canvas.addEventListener('contextmenu', contextMenu)

    const animate = time => {
      if (disposed) return
      frameId = requestAnimationFrame(animate)
      const now = time || performance.now()
      const delta = Math.min((now - previousFrameTime) / 1000, 0.04)
      previousFrameTime = now
      const active = screenRef.current === 'playing'
      for (const water of waterObjects) water.material.uniforms.uTime.value = now * 0.001

      if (active && hasPebbleRef.current) {
        const rangeChange = (Number(keys.has('f')) - Number(keys.has('q'))) * delta * 6
        if (rangeChange) {
          rangeRef.current = THREE.MathUtils.clamp(rangeRef.current + rangeChange, 5, 20)
          if (now - lastRangeUpdate > 120) {
            setRange(Math.round(rangeRef.current))
            lastRangeUpdate = now
          }
        }
      }

      for (const pebble of pebbles) {
        if (pebble.active) {
          pebble.mesh.position.y = 0.2 + Math.sin(now * 0.002 + pebble.phase) * 0.035
          pebble.mesh.rotation.y += delta * 0.75
        }
      }

      const path = hasPebbleRef.current && active ? throwPath() : null
      dots.forEach((dot, index) => {
        dot.visible = Boolean(path)
        if (!path) return
        const t = path.time * ((index + 1) / (dots.length + 1))
        dot.position.copy(path.start).addScaledVector(path.velocity, t)
        dot.position.y -= 0.5 * 9.8 * t * t
      })
      endpoint.visible = Boolean(path)
      if (path) {
        endpoint.position.set(path.end.x, WATER_Y + 0.03, path.end.z)
        endpoint.rotation.z = Math.sin(now / 450) * 0.08
      }

      if (active) {
        const forward = Number(keys.has('w')) - Number(keys.has('s'))
        const side = Number(keys.has('d')) - Number(keys.has('a'))
        const moving = forward !== 0 || side !== 0
        if (moving) {
          camera.getWorldDirection(forwardDirection)
          forwardDirection.y = 0
          forwardDirection.normalize()
          rightDirection.set(-forwardDirection.z, 0, forwardDirection.x)
          moveDirection.copy(forwardDirection).multiplyScalar(forward)
            .addScaledVector(rightDirection, side)
            .normalize()
          const speed = keys.has('shift') ? SPRINT_SPEED : WALK_SPEED
          const nextX = player.position.x + moveDirection.x * speed * delta
          const nextZ = player.position.z + moveDirection.z * speed * delta
          if (!isBlocked(nextX, player.position.z)) player.position.x = THREE.MathUtils.clamp(nextX, -10.8, 10.8)
          if (!isBlocked(player.position.x, nextZ)) player.position.z = THREE.MathUtils.clamp(nextZ, -45.8, 12)
          if (player.grounded && now - footstepTime > (keys.has('shift') ? 300 : 430)) {
            audio?.footstep()
            footstepTime = now
          }
          player.bob += delta * (keys.has('shift') ? 12 : 9)
        }

        const underfoot = floorTopAt(player.position.x, player.position.z)
        const onWater = isInWater(player.position.x, player.position.z)
        const priorWater = player.inWater
        if (player.grounded && keys.has(' ')) {
          player.velocityY = player.inWater ? 6.9 : 7.4
          player.grounded = false
        }
        if (!player.grounded) {
          player.velocityY -= GRAVITY * delta
          player.position.y += player.velocityY * delta
          const landing = floorTopAt(player.position.x, player.position.z)
          if (landing !== null && player.velocityY < 0 && player.position.y <= landing) {
            player.position.y = landing
            player.velocityY = 0
            player.grounded = true
            player.inWater = false
            player.waterSplashMade = false
            player.lastSafe.set(player.position.x, player.position.y, player.position.z)
          } else if (onWater && player.position.y <= WATER_Y + 0.06) {
            player.position.y = WATER_Y - 0.65
            player.velocityY = 0
            player.grounded = true
            player.inWater = true
          }
        } else if (underfoot !== null) {
          player.position.y = underfoot
          player.velocityY = 0
          player.inWater = false
          player.waterSplashMade = false
          player.lastSafe.set(player.position.x, player.position.y, player.position.z)
        } else if (onWater) {
          player.grounded = false
        } else if (player.position.y < -3) {
          player.position.copy(player.lastSafe)
          player.velocityY = 0
          player.grounded = true
          player.inWater = false
        }
        if (player.inWater && !priorWater && !player.waterSplashMade) {
          player.waterSplashMade = true
          playSplash(player.position.x, player.position.z)
          monsterState.mode = 'chase'
          monsterState.target.set(player.position.x, 0, player.position.z)
          monsterState.lastSplash = now
          addMessage('The splash echoes through the halls. RUN.')
        }

        if (player.inWater && monsterState.mode !== 'chase') {
          monsterState.mode = 'chase'
          monsterState.target.set(player.position.x, 0, player.position.z)
        }
        if (!player.inWater && monsterState.mode === 'chase') {
          monsterState.mode = 'patrol'
          monsterState.target.copy(monsterPatrol[monsterState.patrolIndex])
        }

        if (monsterState.mode === 'investigate' && now >= monsterState.investigateUntil) {
          monsterState.mode = 'patrol'
        }
        if (monsterState.mode === 'patrol') {
          const target = monsterPatrol[monsterState.patrolIndex]
          monsterState.target.copy(target)
          if (monster.group.position.distanceTo(target) < 0.55) monsterState.patrolIndex = (monsterState.patrolIndex + 1) % monsterPatrol.length
        } else if (monsterState.mode === 'chase') {
          monsterState.target.set(player.position.x, 0, player.position.z)
        }

        const monsterPosition = monster.group.position
        const difference = monsterState.target.clone().sub(monsterPosition)
        difference.y = 0
        const distance = difference.length()
        if (distance > 0.04) {
          const monsterSpeed = monsterState.mode === 'chase' ? 6.8 : monsterState.mode === 'investigate' ? 5.6 : 1.35
          monsterPosition.addScaledVector(difference.normalize(), Math.min(distance, monsterSpeed * delta))
          monster.group.rotation.y = Math.atan2(-difference.x, -difference.z)
          monsterState.walkPhase += delta * (monsterState.mode === 'chase' ? 12 : 5)
          if (now - monsterFootstepTime > (monsterState.mode === 'chase' ? 390 : 620)) {
            audio?.monsterFootstep()
            monsterFootstepTime = now
          }
        }
        monster.group.position.y = Math.sin(now * 0.004) * 0.045
        monster.limbs.forEach((limb, index) => {
          limb.rotation.x = Math.sin(monsterState.walkPhase + index * 1.2) * (monsterState.mode === 'patrol' ? 0.22 : 0.62)
        })
        monster.petals.forEach((petal, index) => {
          petal.rotation.z += Math.sin(now * 0.002 + index) * 0.0008
        })

        const monsterDistance = Math.hypot(player.position.x - monsterPosition.x, player.position.z - monsterPosition.z)
        if (player.inWater && monsterState.mode === 'chase' && monsterDistance < 1.18) {
          setScreenNow('caught')
          document.exitPointerLock?.()
          audio?.jumpscare()
          addMessage('')
        }
        if (player.position.z < -43.6 && player.grounded && !player.inWater) {
          setScreenNow('won')
          document.exitPointerLock?.()
        }
      }

      for (let index = projectiles.length - 1; index >= 0; index--) {
        const projectile = projectiles[index]
        projectile.age += delta
        const t = Math.min(projectile.age, projectile.duration)
        projectile.mesh.position.copy(projectile.start).addScaledVector(projectile.velocity, t)
        projectile.mesh.position.y -= 0.5 * 9.8 * t * t
        projectile.mesh.rotation.x += delta * 7
        projectile.mesh.rotation.z += delta * 4
        if (projectile.age >= projectile.duration) {
          const x = projectile.mesh.position.x
          const z = projectile.mesh.position.z
          scene.remove(projectile.mesh)
          projectiles.splice(index, 1)
          if (isInWater(x, z)) {
            playSplash(x, z, false)
            if (monsterState.mode !== 'chase') {
              monsterState.mode = 'investigate'
              monsterState.target.set(x, 0, z)
              monsterState.investigateUntil = now + 2600
              addMessage('The monster is investigating your decoy.')
            }
          } else {
            monsterState.mode = monsterState.mode === 'chase' ? 'chase' : 'patrol'
          }
        }
      }

      for (let index = ripples.length - 1; index >= 0; index--) {
        const ripple = ripples[index]
        ripple.age += delta
        ripple.mesh.scale.setScalar(1 + ripple.age * 4.2)
        ripple.mesh.material.opacity = Math.max(0, 0.72 * (1 - ripple.age / 1.3))
        if (ripple.age > 1.3) {
          scene.remove(ripple.mesh)
          ripple.mesh.geometry.dispose()
          ripple.mesh.material.dispose()
          ripples.splice(index, 1)
        }
      }
      for (let index = droplets.length - 1; index >= 0; index--) {
        const drop = droplets[index]
        drop.velocity.y -= 9.8 * delta
        drop.mesh.position.addScaledVector(drop.velocity, delta)
        if (drop.mesh.position.y < WATER_Y) {
          scene.remove(drop.mesh)
          drop.mesh.geometry.dispose()
          drop.mesh.material.dispose()
          droplets.splice(index, 1)
        }
      }

      camera.position.set(player.position.x, player.position.y + EYE_HEIGHT + (player.grounded && !player.inWater ? Math.sin(player.bob) * 0.035 : 0), player.position.z)
      camera.rotation.order = 'YXZ'
      camera.rotation.set(player.pitch, player.yaw, 0)
      const nearMonster = Math.max(0, 1 - Math.hypot(player.position.x - monster.group.position.x, player.position.z - monster.group.position.z) / 8)
      ambient.intensity = 0.34 + nearMonster * 0.18 + (monsterState.mode === 'chase' ? 0.05 : 0)
      lights.forEach((light, index) => {
        light.intensity = 58 + Math.sin(now * 0.0007 + index * 2.4) * 2.5 + (Math.sin(now * 0.002 + index) > 0.999 ? -10 : 0)
      })
      renderer.render(scene, camera)
    }
    frameId = requestAnimationFrame(animate)

    const pebbleCountRef = { current: 0 }
    const hasPebbleRef = { current: false }
    const rangeRef = { current: range }
    gameRef.current.refs = { pebbleCountRef, hasPebbleRef, rangeRef }

    return () => {
      disposed = true
      cancelAnimationFrame(frameId)
      resizeObserver.disconnect()
      window.clearTimeout(messageTimerRef.current)
      window.removeEventListener('mousemove', pointerMove)
      document.removeEventListener('pointerlockchange', pointerLockChange)
      window.removeEventListener('keydown', keyDown)
      window.removeEventListener('keyup', keyUp)
      window.removeEventListener('blur', blur)
      canvas.removeEventListener('mousedown', mouseDown)
      canvas.removeEventListener('pointerdown', pointerDown)
      canvas.removeEventListener('pointerup', pointerUp)
      canvas.removeEventListener('pointercancel', pointerUp)
      canvas.removeEventListener('contextmenu', contextMenu)
      if (document.pointerLockElement === canvas) document.exitPointerLock?.()
      audio?.close()
      renderer.dispose()
      scene.traverse(object => {
        object.geometry?.dispose?.()
        if (Array.isArray(object.material)) object.material.forEach(material => material.dispose())
        else object.material?.dispose?.()
      })
    }
  }, [setScreenNow])

  const pebbleCountRef = gameRef.current?.refs?.pebbleCountRef
  const hasPebbleRef = gameRef.current?.refs?.hasPebbleRef
  const rangeRef = gameRef.current?.refs?.rangeRef
  if (rangeRef) rangeRef.current = range
  if (pebbleCountRef && pebbleCountRef.current !== pebbleCount) pebbleCountRef.current = pebbleCount
  if (hasPebbleRef && hasPebbleRef.current !== hasPebble) hasPebbleRef.current = hasPebble

  const resumeGame = () => {
    gameRef.current?.audio?.context.resume()
    gameRef.current?.canvas.requestPointerLock?.()
    setScreenNow('playing')
  }

  const aiming = hasPebble && screen === 'playing'

  return (
    <section className="poolrooms-game" aria-label="Poolrooms: The Drowned Halls">
      <canvas ref={canvasRef} className="poolrooms-canvas" aria-label="First-person 3D poolrooms game" />
      <div className="poolrooms-vignette" />
      <header className="poolrooms-hud">
        <div>
          <strong>THE DROWNED HALLS</strong>
          <span className="poolrooms-subtitle">A GAMEVERSE ORIGINAL</span>
        </div>
        <div className="poolrooms-inventory">
          <span aria-live="polite">◈ {pebbleCount} / 5</span>
          <button type="button" aria-label="Pause game" onClick={() => { document.exitPointerLock?.(); setScreenNow('paused') }}>Ⅱ</button>
        </div>
      </header>
      {screen === 'playing' && (
        <>
          <div className={`poolrooms-crosshair ${aiming ? 'is-aiming' : ''}`} aria-hidden="true"><i /><i /></div>
          <div className="poolrooms-status">
            <span className={gameRef.current?.monsterState?.mode === 'chase' ? 'is-danger' : ''}>
              {gameRef.current?.monsterState?.mode === 'chase' ? 'IT HEARD YOU' : 'STAY ABOVE THE WATER'}
            </span>
            <small>{aiming ? `THROW · ${range}m · HOLD F / Q TO ADJUST` : 'E · PICK UP PEBBLE'}</small>
          </div>
          {aiming && <div className="poolrooms-aim-readout">F + RANGE&nbsp; / &nbsp;Q − RANGE</div>}
        </>
      )}
      {message && screen === 'playing' && <div className="poolrooms-toast" role="status">{message}</div>}
      {screen === 'menu' && (
        <div className="poolrooms-overlay">
          <div className="poolrooms-card poolrooms-title-card">
            <span className="poolrooms-kicker">GAMEVERSE ORIGINAL · FIRST-PERSON HORROR</span>
            <h1>THE<br /><em>DROWNED HALLS</em></h1>
            <p>The lights hum. The water is still. Something moves beneath the reflections.</p>
            <div className="poolrooms-actions">
              <button className="poolrooms-primary" onClick={startGame}>ENTER THE POOLROOMS</button>
              <button className="poolrooms-secondary" onClick={() => setSettingsOpen(true)}>SETTINGS</button>
            </div>
            <div className="poolrooms-tutorial">
              <span>WASD MOVE</span><span>MOUSE LOOK</span><span>SPACE JUMP</span><span>SHIFT SPRINT</span>
              <span>E PICK UP</span><span>CLICK THROW</span><span>F / Q RANGE</span>
            </div>
            <small>Headphones recommended · Desktop controls</small>
          </div>
        </div>
      )}
      {screen === 'paused' && (
        <div className="poolrooms-overlay">
          <div className="poolrooms-card poolrooms-small-card">
            <span className="poolrooms-kicker">THE WATER IS WAITING</span>
            <h2>PAUSED</h2>
            <button className="poolrooms-primary" onClick={resumeGame}>RESUME</button>
            <button className="poolrooms-secondary" onClick={() => { document.exitPointerLock?.(); setScreenNow('menu') }}>MAIN MENU</button>
          </div>
        </div>
      )}
      {(screen === 'caught' || screen === 'won') && (
        <div className={`poolrooms-overlay ${screen === 'caught' ? 'poolrooms-jumpscare' : ''}`}>
          <div className="poolrooms-card poolrooms-small-card">
            <span className="poolrooms-kicker">{screen === 'won' ? 'SOMEWHERE, A DOOR OPENS' : 'IT FOUND YOU'}</span>
            <h2>{screen === 'won' ? 'THE EXIT' : 'DON’T LOOK BACK'}</h2>
            <p>{screen === 'won' ? 'You made it out of the drowned halls.' : 'The water remembers every sound.'}</p>
            <button className="poolrooms-primary" onClick={startGame}>{screen === 'won' ? 'PLAY AGAIN' : 'RESTART'}</button>
            <button className="poolrooms-secondary" onClick={() => setScreenNow('menu')}>MAIN MENU</button>
          </div>
        </div>
      )}
      {settingsOpen && (
        <div className="poolrooms-overlay poolrooms-settings-overlay">
          <div className="poolrooms-card poolrooms-small-card">
            <span className="poolrooms-kicker">MAKE YOURSELF AT HOME</span>
            <h2>SETTINGS</h2>
            <label>AMBIENCE <input type="range" min="0" max="1" step="0.05" value={volume} onChange={event => {
              const next = Number(event.target.value)
              setVolume(next)
              gameRef.current?.audio?.setVolume(next)
            }} /></label>
            <label>MOUSE SENSITIVITY <input type="range" min="0.0007" max="0.004" step="0.0001" value={sensitivity} onChange={event => setSensitivity(Number(event.target.value))} /></label>
            <button className="poolrooms-secondary" onClick={() => setSettingsOpen(false)}>BACK</button>
          </div>
        </div>
      )}
      <footer className="poolrooms-footer">
        <span>WASD MOVE <b>·</b> SPACE JUMP <b>·</b> SHIFT SPRINT <b>·</b> E PICK UP</span>
        <span>F / Q ADJUST THROW <b>·</b> LEFT CLICK THROW <b>·</b> ESC / P PAUSE</span>
      </footer>
    </section>
  )
}

export default PoolroomsGame
