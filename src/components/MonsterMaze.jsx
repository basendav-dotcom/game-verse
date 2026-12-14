import { useEffect, useRef, useState } from 'react'
import monsterImage from '../assets/images/monster_black_animation.webp'
import monsterWalkSprites from '../assets/images/monster_walk_sprites.png'
import wallpaperImage from '../assets/images/Screenshot 2026-10-31 at 9.01.39 PM.png'
import { createSupabaseClient, isSupabaseConfigured } from '../utils/supabase'

const mazeWidth = 31
const mazeHeight = 31

function createMaze() {
  const cells = Array.from({ length: mazeHeight }, () => Array(mazeWidth).fill('#'))
  let seed = 72431
  const random = () => {
    seed = (seed * 16807) % 2147483647
    return (seed - 1) / 2147483646
  }
  const directions = [[0, -2], [2, 0], [0, 2], [-2, 0]]
  const stack = [{ x: 1, y: 1 }]
  cells[1][1] = '.'

  while (stack.length) {
    const current = stack[stack.length - 1]
    const neighbors = directions
      .map(([dx, dy]) => ({ x: current.x + dx, y: current.y + dy, dx, dy }))
      .filter(({ x, y }) => x > 0 && x < mazeWidth - 1 && y > 0 && y < mazeHeight - 1 && cells[y][x] === '#')

    if (!neighbors.length) {
      stack.pop()
      continue
    }

    const next = neighbors[Math.floor(random() * neighbors.length)]
    cells[current.y + next.dy / 2][current.x + next.dx / 2] = '.'
    cells[next.y][next.x] = '.'
    stack.push({ x: next.x, y: next.y })
  }

  for (let y = 1; y < mazeHeight - 1; y++) {
    for (let x = 1; x < mazeWidth - 1; x++) {
      const horizontalPassage = x % 2 === 0 && y % 2 === 1
      const verticalPassage = x % 2 === 1 && y % 2 === 0
      if (cells[y][x] !== '#' || random() > 0.45) continue
      if (horizontalPassage && cells[y][x - 1] === '.' && cells[y][x + 1] === '.') cells[y][x] = '.'
      if (verticalPassage && cells[y - 1][x] === '.' && cells[y + 1][x] === '.') cells[y][x] = '.'
    }
  }

  cells[mazeHeight - 2][mazeWidth - 2] = 'E'
  return cells.map(row => row.join(''))
}

const maze = createMaze()
const exit = { x: mazeWidth - 2, y: mazeHeight - 2 }

const startingKeys = [
  { x: 7, y: 7 },
  { x: 15, y: 15 },
  { x: 23, y: 23 },
]
const startingEnergyDrinks = [
  { x: 5, y: 3 },
  { x: 11, y: 9 },
  { x: 19, y: 5 },
  { x: 25, y: 15 },
  { x: 7, y: 23 },
  { x: 21, y: 27 },
]
const fieldOfView = Math.PI / 3
const canvasWidth = 1280
const canvasHeight = 720
const monsterStepInterval = 420
const monsterStepDuration = 300

function wrapAngle(angle) {
  while (angle > Math.PI) angle -= Math.PI * 2
  while (angle < -Math.PI) angle += Math.PI * 2
  return angle
}

function isWall(x, y) {
  const tile = maze[Math.floor(y)]?.[Math.floor(x)]
  return tile === undefined || tile === '#'
}

function findAimedEnergyDrink(world, width, height, time, player = world.player) {
  const horizon = height * (0.43 - player.pitch)
  let aimedDrink = null
  let closestDistance = Infinity

  for (const drink of world.energyDrinks) {
    if (drink.collected) continue
    const x = drink.x + 0.5
    const y = drink.y + 0.5
    const dx = x - player.x
    const dy = y - player.y
    const distance = Math.hypot(dx, dy)
    if (distance > 12 || distance < 0.3) continue

    const relativeAngle = wrapAngle(Math.atan2(dy, dx) - player.angle)
    if (Math.abs(relativeAngle) > fieldOfView / 2) continue
    const screenX = width / 2 + (relativeAngle / (fieldOfView / 2)) * (width / 2)
    const spriteHeight = Math.min(height * 0.7, (height * 0.4) / distance)
    const markerSize = Math.max(5, spriteHeight * 0.17)
    const screenY = horizon + spriteHeight * 0.25 + Math.sin(time / 220) * 4 - markerSize * 0.6
    const targetRadiusX = Math.max(24, width * 0.04)
    const targetRadiusY = Math.max(30, height * 0.07)
    if (Math.abs(screenX - width / 2) > targetRadiusX || Math.abs(screenY - height / 2) > targetRadiusY) continue

    let visible = true
    for (let step = 0.05; step < distance - 0.25; step += 0.05) {
      if (isWall(player.x + Math.cos(player.angle + relativeAngle) * step, player.y + Math.sin(player.angle + relativeAngle) * step)) {
        visible = false
        break
      }
    }
    if (visible && distance < closestDistance) {
      aimedDrink = drink
      closestDistance = distance
    }
  }
  return aimedDrink
}

function findEnemyStep(enemy, player) {
  const start = { x: Math.floor(player.x), y: Math.floor(player.y) }
  const queue = [start]
  const distances = new Map([[`${start.x},${start.y}`, 0]])
  const directions = [[1, 0], [-1, 0], [0, 1], [0, -1]]

  for (let i = 0; i < queue.length; i++) {
    const current = queue[i]
    for (const [dx, dy] of directions) {
      const x = current.x + dx
      const y = current.y + dy
      const key = `${x},${y}`
      if (isWall(x + 0.5, y + 0.5) || distances.has(key)) continue
      distances.set(key, distances.get(`${current.x},${current.y}`) + 1)
      queue.push({ x, y })
    }
  }

  let best = enemy
  let bestDistance = distances.get(`${Math.floor(enemy.x)},${Math.floor(enemy.y)}`) ?? Infinity
  for (const [dx, dy] of directions) {
    const x = Math.floor(enemy.x) + dx
    const y = Math.floor(enemy.y) + dy
    const distance = distances.get(`${x},${y}`)
    if (distance !== undefined && distance < bestDistance) {
      best = { x: x + 0.5, y: y + 0.5 }
      bestDistance = distance
    }
  }
  return best
}

function createWorld(players) {
  const starts = [{ x: 1.5, y: 1.5 }]
  const startNeighbors = [[1, 0], [0, 1], [-1, 0], [0, -1]]
    .map(([dx, dy]) => ({ x: 1.5 + dx, y: 1.5 + dy }))
    .filter(({ x, y }) => !isWall(x, y))
  if (startNeighbors.length) starts.push(startNeighbors[0])

  const gamePlayers = players.map((player, index) => ({
    id: player.id,
    name: player.name,
    x: starts[index]?.x ?? starts[0].x,
    y: starts[index]?.y ?? starts[0].y,
    angle: Math.PI / 2,
    pitch: 0,
    stamina: 100,
    energyDrinkCount: 0,
  }))

  return {
    player: gamePlayers[0],
    players: gamePlayers,
    enemy: { x: mazeWidth - 1.5, y: 1.5 },
    enemyMoveFrom: { x: mazeWidth - 1.5, y: 1.5 },
    enemyMoveTo: { x: mazeWidth - 1.5, y: 1.5 },
    keys: startingKeys.map(key => ({ ...key, collected: false })),
    energyDrinks: startingEnergyDrinks.map(drink => ({ ...drink, collected: false })),
    lastEnemyMove: 0,
    lastStaminaUpdate: 0,
  }
}

function createSnapshot(world, status) {
  return {
    status,
    players: world.players.map(player => ({ ...player })),
    enemy: { ...world.enemy },
    enemyMoveFrom: { ...world.enemyMoveFrom },
    enemyMoveTo: { ...world.enemyMoveTo },
    enemyMoving: world.enemyMoving,
    keys: world.keys.map(key => ({ ...key })),
    energyDrinks: world.energyDrinks.map(drink => ({ ...drink })),
    lastEnemyMove: world.lastEnemyMove,
  }
}

function isValidSnapshot(snapshot) {
  const isPosition = position => position
    && Number.isFinite(position.x)
    && Number.isFinite(position.y)
    && position.x >= 0
    && position.y >= 0
    && position.x < mazeWidth
    && position.y < mazeHeight
  return snapshot
    && ['playing', 'caught', 'won'].includes(snapshot.status)
    && Array.isArray(snapshot.players)
    && snapshot.players.length > 0
    && snapshot.players.length <= 2
    && snapshot.players.every(player => (
      player
      && typeof player.id === 'string'
      && player.id.length <= 64
      && typeof player.name === 'string'
      && player.name.length <= 32
      && isPosition(player)
      && Number.isFinite(player.angle)
      && Number.isFinite(player.pitch)
      && Number.isFinite(player.stamina)
      && player.stamina >= 0
      && player.stamina <= 100
      && Number.isFinite(player.energyDrinkCount)
      && player.energyDrinkCount >= 0
      && player.energyDrinkCount <= startingEnergyDrinks.length
    ))
    && isPosition(snapshot.enemy)
    && isPosition(snapshot.enemyMoveFrom ?? snapshot.enemy)
    && isPosition(snapshot.enemyMoveTo ?? snapshot.enemy)
    && Array.isArray(snapshot.keys)
    && snapshot.keys.length === startingKeys.length
    && snapshot.keys.every(key => key && Number.isInteger(key.x) && Number.isInteger(key.y) && typeof key.collected === 'boolean')
    && Array.isArray(snapshot.energyDrinks)
    && snapshot.energyDrinks.length === startingEnergyDrinks.length
    && snapshot.energyDrinks.every(drink => drink && Number.isInteger(drink.x) && Number.isInteger(drink.y) && typeof drink.collected === 'boolean')
}

function drawMonster(ctx, image, x, floor, height, frame) {
  const frameCount = 5
  const frameWidth = image.naturalWidth / frameCount
  const scale = height / image.naturalHeight
  ctx.save()
  ctx.translate(x, floor)
  ctx.scale(scale, scale)
  ctx.globalAlpha = 0.94
  ctx.shadowColor = 'rgba(0, 0, 0, .85)'
  ctx.shadowBlur = height * 0.08
  ctx.filter = 'none'
  ctx.drawImage(
    image,
    frame * frameWidth, 0, frameWidth, image.naturalHeight,
    -frameWidth / 2, -image.naturalHeight, frameWidth, image.naturalHeight,
  )
  ctx.restore()
}

function drawScene(ctx, world, time) {
  const { width, height } = ctx.canvas
  const player = world.player
  const horizon = height * (0.43 - player.pitch)
  const rayCount = Math.min(720, Math.max(300, Math.ceil(width / 3)))
  const stripWidth = width / rayCount
  const depthBuffer = new Float32Array(rayCount)

  const flicker = 0.94 + Math.sin(time / 380) * 0.035 + (Math.sin(time / 91) > 0.985 ? 0.08 : 0)
  ctx.fillStyle = '#908b5a'
  ctx.fillRect(0, 0, width, horizon)
  for (const [x, y] of [[0, 0], [width, 0], [0, horizon], [width, horizon]]) {
    const cornerShade = ctx.createRadialGradient(x, y, 0, x, y, horizon * 0.65)
    cornerShade.addColorStop(0, 'rgba(77, 65, 18, 0.28)')
    cornerShade.addColorStop(0.55, 'rgba(77, 65, 18, 0.12)')
    cornerShade.addColorStop(1, 'rgba(77, 65, 18, 0)')
    ctx.fillStyle = cornerShade
    ctx.fillRect(0, 0, width, horizon)
  }
  const floor = ctx.createLinearGradient(0, horizon, 0, height)
  floor.addColorStop(0, '#765c1b')
  floor.addColorStop(0.42, '#574316')
  floor.addColorStop(1, '#211b0d')
  ctx.fillStyle = floor
  ctx.fillRect(0, horizon, width, height - horizon)

  for (let column = 0; column < rayCount; column++) {
    const camera = (column / rayCount) * 2 - 1
    const rayAngle = player.angle + Math.atan(camera * Math.tan(fieldOfView / 2))
    const rayX = Math.cos(rayAngle)
    const rayY = Math.sin(rayAngle)
    let mapX = Math.floor(player.x)
    let mapY = Math.floor(player.y)
    const deltaX = Math.abs(1 / (rayX || 0.0001))
    const deltaY = Math.abs(1 / (rayY || 0.0001))
    const stepX = rayX < 0 ? -1 : 1
    const stepY = rayY < 0 ? -1 : 1
    let sideX = (rayX < 0 ? player.x - mapX : mapX + 1 - player.x) * deltaX
    let sideY = (rayY < 0 ? player.y - mapY : mapY + 1 - player.y) * deltaY
    let side = 0
    let distance = 0

    while (distance < 18) {
      if (sideX < sideY) {
        distance = sideX
        sideX += deltaX
        mapX += stepX
        side = 0
      } else {
        distance = sideY
        sideY += deltaY
        mapY += stepY
        side = 1
      }
      if (maze[mapY]?.[mapX] === '#') break
    }

    const correctedDistance = Math.max(0.1, distance * Math.cos(rayAngle - player.angle))
    depthBuffer[column] = correctedDistance
    const wallHeight = Math.min(height * 1.5, (height * 0.86) / correctedDistance)
    const wallTop = horizon - wallHeight / 2
    const wallPosition = side === 0
      ? player.y + distance * rayY
      : player.x + distance * rayX
    const wallU = wallPosition - Math.floor(wallPosition)
    const wallCell = Math.floor(wallPosition * 8)
    const variation = Math.sin(wallCell * 12.9898 + mapX * 78.233 + mapY * 37.719) * 5
    const shade = Math.max(0.1, 1 - correctedDistance / 13) * (side ? 0.72 : 1) * flicker
    const red = Math.floor((151 + variation) * shade)
    const green = Math.floor((119 + variation * 0.82) * shade)
    const blue = Math.floor((37 + variation * 0.32) * shade)

    const shadowTop = Math.max(0, wallTop - 14)
    if (wallTop > 0) {
      const jointShadow = ctx.createLinearGradient(0, shadowTop, 0, wallTop)
      jointShadow.addColorStop(0, 'rgba(43, 36, 12, 0)')
      jointShadow.addColorStop(0.65, 'rgba(43, 36, 12, 0.12)')
      jointShadow.addColorStop(1, 'rgba(43, 36, 12, 0.24)')
      ctx.fillStyle = jointShadow
      ctx.fillRect(column * stripWidth, shadowTop, stripWidth + 1, wallTop - shadowTop)
    }

    if (world.wallpaper?.complete && world.wallpaper.naturalWidth) {
      const sourceWidth = world.wallpaper.naturalWidth / rayCount
      const sourceX = Math.min(
        world.wallpaper.naturalWidth - sourceWidth,
        wallU * world.wallpaper.naturalWidth,
      )
      ctx.drawImage(
        world.wallpaper,
        sourceX, 0, sourceWidth, world.wallpaper.naturalHeight * 0.27,
        column * stripWidth, wallTop, stripWidth + 1, wallHeight,
      )
      ctx.fillStyle = `rgba(18, 19, 5, ${Math.max(0, Math.min(0.84, 1 - shade))})`
      ctx.fillRect(column * stripWidth, wallTop, stripWidth + 1, wallHeight)
    } else {
      ctx.fillStyle = `rgb(${red}, ${green}, ${blue})`
      ctx.fillRect(column * stripWidth, wallTop, stripWidth + 1, wallHeight)
    }
    const seam = Math.min(wallU, 1 - wallU)
    if (seam < 0.018 || Math.abs(wallU - 0.5) < 0.012) {
      ctx.fillStyle = `rgba(43, 31, 8, ${0.24 * shade})`
      ctx.fillRect(column * stripWidth, wallTop, stripWidth + 1, wallHeight)
    }
    if (column % 2 === 0) {
      const stain = Math.sin(mapX * 21 + mapY * 13 + Math.floor(wallU * 19)) > 0.72
      if (stain) {
        ctx.fillStyle = `rgba(45, 33, 8, ${0.055 * shade})`
        ctx.fillRect(column * stripWidth, wallTop + wallHeight * 0.3, stripWidth + 1, wallHeight * 0.28)
      }
    }
    if (wallHeight > 22 && (column % 2 === 0)) {
      ctx.fillStyle = `rgba(255, 226, 135, ${0.07 * shade})`
      ctx.fillRect(column * stripWidth, wallTop + wallHeight * 0.08, stripWidth + 1, Math.max(1, wallHeight * 0.008))
      ctx.fillStyle = `rgba(48, 35, 9, ${0.14 * shade})`
      ctx.fillRect(column * stripWidth, wallTop + wallHeight * 0.94, stripWidth + 1, Math.max(1, wallHeight * 0.012))
    }
  }

  const drawCeilingLight = (x, y) => {
    const dx = x - player.x
    const dy = y - player.y
    const distance = Math.hypot(dx, dy)
    const relativeAngle = wrapAngle(Math.atan2(dy, dx) - player.angle)
    if (Math.abs(relativeAngle) > fieldOfView / 2 || distance < 0.3) return
    const screenX = width / 2 + (relativeAngle / (fieldOfView / 2)) * (width / 2)
    const column = Math.max(0, Math.min(rayCount - 1, Math.floor(screenX / stripWidth)))
    if (depthBuffer[column] < distance - 0.15) return
    const scale = height / distance
    const lampWidth = Math.max(3, scale * 0.32)
    const lampHeight = Math.max(2, scale * 0.035)
    const lampY = horizon - scale * 0.35
    const glow = ctx.createRadialGradient(screenX, lampY, 1, screenX, lampY, lampWidth * 2.3)
    glow.addColorStop(0, `rgba(255, 239, 177, ${0.5 * flicker})`)
    glow.addColorStop(1, 'rgba(255, 226, 135, 0)')
    ctx.fillStyle = glow
    ctx.fillRect(screenX - lampWidth * 2.3, lampY - lampWidth * 2.3, lampWidth * 4.6, lampWidth * 4.6)
    ctx.fillStyle = `rgba(255, 247, 207, ${0.9 * flicker})`
    ctx.fillRect(screenX - lampWidth / 2, lampY - lampHeight / 2, lampWidth, lampHeight)
    ctx.fillStyle = 'rgba(73, 55, 15, .55)'
    ctx.fillRect(screenX - lampWidth / 2, lampY + lampHeight / 2, lampWidth, Math.max(1, lampHeight * 0.3))
  }

  drawCeilingLight(3.5, 5.5)
  drawCeilingLight(15.5, 15.5)
  drawCeilingLight(27.5, 23.5)

  const drawMarker = (x, y, color, size, kind, label = '') => {
    const dx = x - player.x
    const dy = y - player.y
    const distance = Math.hypot(dx, dy)
    const relativeAngle = wrapAngle(Math.atan2(dy, dx) - player.angle)
    if (Math.abs(relativeAngle) > fieldOfView / 2 + 0.08 || distance < 0.2) return
    const screenX = width / 2 + (relativeAngle / (fieldOfView / 2)) * (width / 2)
    const column = Math.max(0, Math.min(rayCount - 1, Math.floor(screenX / stripWidth)))
    if (depthBuffer[column] < distance - 0.15) return
    const spriteHeight = Math.min(height * 0.7, (height * size) / distance)
    const floorY = horizon + spriteHeight * 0.5
    if (kind === 'monster') {
      if (world.enemyWalkSprites?.complete && world.enemyWalkSprites.naturalWidth) {
        const walkFrame = world.enemyMoving
          ? Math.floor((time - world.lastEnemyMove) / 150) % 5
          : 0
        drawMonster(ctx, world.enemyWalkSprites, screenX, floorY, spriteHeight, walkFrame)
      }
      return
    }
    const markerSize = Math.max(5, spriteHeight * 0.17)
    ctx.save()
    ctx.translate(screenX, horizon + spriteHeight * 0.25 + Math.sin(time / 220) * 4)
    ctx.fillStyle = color
    ctx.shadowColor = color
    ctx.shadowBlur = 18
    if (kind === 'drink') {
      ctx.shadowBlur = 10
      ctx.shadowColor = 'rgba(255, 255, 255, 0.7)'
      ctx.fillStyle = '#f4f1e6'
      ctx.fillRect(-markerSize * 0.42, -markerSize * 1.25, markerSize * 0.84, markerSize * 1.65)
      ctx.fillStyle = '#c9c5b7'
      ctx.fillRect(-markerSize * 0.34, -markerSize * 1.42, markerSize * 0.68, markerSize * 0.2)
      ctx.fillStyle = '#b93d32'
      ctx.fillRect(-markerSize * 0.42, -markerSize * 0.45, markerSize * 0.84, markerSize * 0.24)
      ctx.fillStyle = 'rgba(255, 255, 255, 0.65)'
      ctx.fillRect(-markerSize * 0.24, -markerSize * 1.15, markerSize * 0.12, markerSize * 0.58)
    } else if (kind === 'exit') {
      ctx.fillRect(-markerSize / 2, -markerSize * 2, markerSize, markerSize * 2)
      ctx.strokeStyle = color
      ctx.lineWidth = 3
      ctx.strokeRect(-markerSize, -markerSize * 2.3, markerSize * 2, markerSize * 2.5)
    } else if (kind === 'player') {
      ctx.beginPath()
      ctx.ellipse(0, -markerSize * 0.6, markerSize * 0.42, markerSize * 0.78, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.font = `bold ${Math.max(10, markerSize * 0.6)}px sans-serif`
      ctx.textAlign = 'center'
      ctx.fillText(label, 0, -markerSize * 1.8)
    } else {
      ctx.rotate(Math.PI / 4)
      ctx.fillRect(-markerSize / 2, -markerSize / 2, markerSize, markerSize)
    }
    ctx.restore()
  }

  for (const key of world.keys) {
    if (!key.collected) drawMarker(key.x + 0.5, key.y + 0.5, '#ffe46b', 0.28, 'key')
  }
  for (const drink of world.energyDrinks) {
    if (!drink.collected) drawMarker(drink.x + 0.5, drink.y + 0.5, '#f4f1e6', 0.4, 'drink')
  }
  for (const otherPlayer of world.players ?? []) {
    if (otherPlayer.id !== player.id) {
      drawMarker(otherPlayer.x, otherPlayer.y, '#7ce5ff', 0.75, 'player', otherPlayer.name)
    }
  }
  drawMarker(exit.x + 0.5, exit.y + 0.5, world.keys.every(key => key.collected) ? '#76ffd1' : '#ff6b5e', 0.75, 'exit')
  drawMarker(world.enemy.x, world.enemy.y, '#1a1008', 1.5, 'monster')

  const monsterDistance = Math.hypot(player.x - world.enemy.x, player.y - world.enemy.y)
  const alarm = Math.max(0, 1 - monsterDistance / 4.5)
  const vignette = ctx.createRadialGradient(width / 2, height * 0.48, height * 0.08, width / 2, height * 0.48, width * 0.7)
  vignette.addColorStop(0, 'rgba(0, 0, 0, 0)')
  vignette.addColorStop(0.66, `rgba(40, 12, 4, ${alarm * (0.08 + Math.sin(time / 115) * 0.035)})`)
  vignette.addColorStop(1, `rgba(0, 0, 0, ${0.68 + alarm * 0.12})`)
  ctx.fillStyle = vignette
  ctx.fillRect(0, 0, width, height)
  ctx.fillStyle = 'rgba(255, 236, 155, .75)'
  ctx.fillRect(width / 2 - 3, height / 2 - 3, 7, 7)
  if (world.noisePattern) {
    ctx.save()
    ctx.globalAlpha = 0.12
    ctx.fillStyle = world.noisePattern
    ctx.fillRect(0, 0, width, height)
    ctx.restore()
  }
}

function MonsterMaze() {
  const canvasRef = useRef(null)
  const worldRef = useRef(null)
  const keyCountRef = useRef(0)
  const pressedRef = useRef(new Set())
  const dragRef = useRef(null)
  const networkRef = useRef(null)
  const [status, setStatus] = useState('intro')
  const [keyCount, setKeyCount] = useState(0)
  const [energyDrinkCount, setEnergyDrinkCount] = useState(0)
  const [message, setMessage] = useState('')
  const [stamina, setStamina] = useState(100)
  const [roomCodeInput, setRoomCodeInput] = useState(() => new URLSearchParams(window.location.search).get('room') ?? '')
  const [online, setOnline] = useState({ phase: 'idle', roomCode: '', role: null, players: [], error: '' })
  const [copied, setCopied] = useState(false)

  const applySnapshot = (world, snapshot) => {
    world.players = snapshot.players.map(player => ({ ...player }))
    const playerId = networkRef.current?.playerId
    world.player = world.players.find(player => player.id === playerId) ?? world.players[0]
    world.enemy = { ...snapshot.enemy }
    world.enemyMoveFrom = { ...(snapshot.enemyMoveFrom ?? snapshot.enemy) }
    world.enemyMoveTo = { ...(snapshot.enemyMoveTo ?? snapshot.enemy) }
    world.enemyMoving = Boolean(snapshot.enemyMoving)
    world.keys = snapshot.keys.map(key => ({ ...key }))
    world.energyDrinks = snapshot.energyDrinks.map(drink => ({ ...drink }))
    world.lastEnemyMove = snapshot.lastEnemyMove ?? 0
    keyCountRef.current = world.keys.filter(key => key.collected).length
    setKeyCount(keyCountRef.current)
    setEnergyDrinkCount(world.player.energyDrinkCount)
    setStamina(world.player.stamina)
  }

  const startGame = (players = [{ id: 'solo', name: 'You' }], role = null, snapshot = null) => {
    const network = networkRef.current
    if (network) {
      network.role = role
      network.inputs = {}
      network.lastInputSent = 0
      network.lastSnapshotSent = 0
      network.pendingActions = new Set()
    }
    worldRef.current = createWorld(players)
    if (snapshot) applySnapshot(worldRef.current, snapshot)
    else {
      worldRef.current.player = worldRef.current.players.find(player => player.id === network?.playerId)
        ?? worldRef.current.players[0]
      setKeyCount(0)
      keyCountRef.current = 0
      setEnergyDrinkCount(0)
      setStamina(100)
    }
    pressedRef.current.clear()
    setMessage('')
    setStatus('playing')
    if (network) setOnline(current => ({ ...current, phase: 'playing' }))
  }

  const setRoomInUrl = roomCode => {
    const url = new URL(window.location.href)
    url.searchParams.set('room', roomCode)
    window.history.replaceState({}, '', url)
  }

  const playersInPresence = channel => Object.values(channel.presenceState())
    .flat()
    .filter(player => player && typeof player.playerId === 'string')
    .filter((player, index, list) => list.findIndex(item => item.playerId === player.playerId) === index)
    .map(player => ({ id: player.playerId, name: player.name, host: Boolean(player.host) }))

  const sendRealtime = (channel, event, payload) => {
    channel.send({ type: 'broadcast', event, payload })
      .then(result => {
        if (result !== 'ok') throw new Error(`Realtime message was not sent (${result}).`)
      })
      .catch(error => {
        console.error(`Yellow Halls ${event} broadcast failed:`, error)
        setOnline(current => ({ ...current, error: 'Connection interrupted. Check your internet connection.' }))
        if (networkRef.current?.role === 'guest' && worldRef.current) {
          setMessage('Connection to the host was lost. Leave the room to start again.')
          setStatus('disconnected')
        }
      })
  }

  const connectRoom = async (mode, requestedCode = '') => {
    const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
    const bytes = window.crypto.getRandomValues(new Uint8Array(8))
    const generatedCode = Array.from(bytes, byte => alphabet[byte % alphabet.length]).join('')
    const roomCode = mode === 'host'
      ? generatedCode
      : requestedCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '')
    if (roomCode.length !== 8) {
      setOnline(current => ({ ...current, error: 'Enter the 8-character room code.' }))
      return
    }

    if (!isSupabaseConfigured) {
      if (typeof BroadcastChannel === 'undefined') {
        setOnline(current => ({
          ...current,
          phase: 'error',
          error: 'This browser does not support local co-op rooms. Try a current browser or configure Supabase.',
        }))
        return
      }

      const oldChannel = networkRef.current?.channel
      if (oldChannel) await oldChannel.unsubscribe()

      const playerId = window.crypto.randomUUID()
      const name = `Player ${playerId.slice(0, 4).toUpperCase()}`
      const broadcast = new BroadcastChannel(`yellow-halls-${roomCode}`)
      const player = { playerId, name, host: mode === 'host' }
      const players = new Map([[playerId, player]])

      const presenceState = () => {
        const state = {}
        players.forEach((value, id) => { state[id] = [value] })
        return state
      }

      const channel = {
        presenceState,
        send: ({ event, payload }) => {
          broadcast.postMessage({ event, payload })
          return Promise.resolve('ok')
        },
        unsubscribe: async () => {
          broadcast.postMessage({ event: 'presence-leave', payload: { playerId } })
          broadcast.close()
          return 'ok'
        },
      }

      let hostId = mode === 'host' ? playerId : null
      networkRef.current = {
        client: null,
        channel,
        role: mode === 'host' ? 'host' : 'guest',
        playerId,
        roomCode,
        inputs: {},
        pendingActions: new Set(),
        lastInputSent: 0,
        lastSnapshotSent: 0,
        hostId,
      }
      setRoomInUrl(roomCode)
      setOnline({ phase: 'waiting', roomCode, role: mode, players: [player], error: '' })

      if (mode === 'join') {
        setOnline(current => ({ ...current, phase: 'connecting', players: [], error: '' }))
      }

      broadcast.onmessage = ({ data }) => {
        if (!data?.event) return
        const network = networkRef.current
        if (!network || network.roomCode !== roomCode) return

        if (data.event === 'presence-state') {
          const nextPlayers = Array.isArray(data.payload?.players) ? data.payload.players : []
          nextPlayers.forEach(nextPlayer => {
            if (nextPlayer?.playerId) players.set(nextPlayer.playerId, nextPlayer)
          })
          const host = nextPlayers.find(nextPlayer => nextPlayer.host)
          if (host) hostId = host.playerId
          if (network.role === 'guest') {
            network.hostId = hostId
            setOnline(current => ({
              ...current,
              phase: 'waiting',
              role: 'join',
              players: nextPlayers,
              error: '',
            }))
          } else {
            setOnline(current => ({ ...current, players: Array.from(players.values()) }))
          }
        } else if (data.event === 'presence-request' && network.role === 'host') {
          broadcast.postMessage({
            event: 'presence-state',
            payload: { players: Array.from(players.values()) },
          })
        } else if (data.event === 'presence-join' && network.role === 'host') {
          const nextPlayer = data.payload
          if (nextPlayer?.playerId && nextPlayer.playerId !== playerId) {
            players.set(nextPlayer.playerId, nextPlayer)
            broadcast.postMessage({
              event: 'presence-state',
              payload: { players: Array.from(players.values()) },
            })
            setOnline(current => ({ ...current, players: Array.from(players.values()) }))
          }
        } else if (data.event === 'presence-leave') {
          const leftId = data.payload?.playerId
          if (leftId) players.delete(leftId)
          const remaining = Array.from(players.values())
          setOnline(current => ({ ...current, players: remaining }))
          if (network.role === 'guest' && leftId === hostId) {
            setOnline(current => ({
              ...current,
              phase: 'error',
              error: 'The host disconnected. This co-op run has ended.',
            }))
            setStatus('disconnected')
          }
        } else if (data.event === 'game-start' && network.role === 'guest') {
          if (isValidSnapshot(data.payload?.snapshot)) {
            startGame(data.payload.snapshot.players, 'guest', data.payload.snapshot)
          }
        } else if (data.event === 'game-state' && network.role === 'guest') {
          const world = worldRef.current
          if (world && isValidSnapshot(data.payload?.snapshot)) {
            applySnapshot(world, data.payload.snapshot)
            if (data.payload.snapshot.status !== 'playing') setStatus(data.payload.snapshot.status)
          }
        } else if (data.event === 'player-input' && network.role === 'host') {
          const payload = data.payload
          const world = worldRef.current
          if (!payload || typeof payload.playerId !== 'string') return
          if (!world?.players.some(nextPlayer => nextPlayer.id === payload.playerId && nextPlayer.id !== network.playerId)) return
          if (!Array.isArray(payload.keys) || !Array.isArray(payload.actions)) return
          network.inputs[payload.playerId] = {
            keys: payload.keys.filter(key => ['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift'].includes(key)),
            actions: payload.actions.filter(action => action === 'e' || action === 'q'),
            angle: Number.isFinite(payload.angle) ? payload.angle : undefined,
            pitch: Number.isFinite(payload.pitch) ? Math.max(-0.3, Math.min(0.3, payload.pitch)) : undefined,
            receivedAt: performance.now(),
          }
        }
      }

      if (mode === 'join') {
        broadcast.postMessage({ event: 'presence-request', payload: {} })
        broadcast.postMessage({ event: 'presence-join', payload: player })
        window.setTimeout(() => {
          if (networkRef.current?.channel === channel && hostId === null) {
            broadcast.close()
            networkRef.current = null
            setOnline(current => ({
              ...current,
              phase: 'error',
              roomCode: '',
              role: null,
              players: [],
              error: 'Room not found. Open the room in another tab on this browser.',
            }))
          }
        }, 4000)
      }

      return
    }

    const oldChannel = networkRef.current?.channel
    if (oldChannel) await oldChannel.unsubscribe()

    const playerId = window.crypto.randomUUID()
    const name = `Player ${playerId.slice(0, 4).toUpperCase()}`
    let client
    try {
      client = createSupabaseClient()
    } catch (error) {
      console.error('Yellow Halls Supabase setup is invalid:', error)
      setOnline(current => ({ ...current, error: 'Supabase settings are invalid. Check the site environment variables.' }))
      return
    }
    const channel = client.channel(`yellow-halls-${roomCode}`, {
      config: {
        broadcast: { self: false },
        presence: { key: playerId },
      },
    })
    let tracked = false
    let hostId = null
    const connectionTimeout = window.setTimeout(() => {
      if (tracked || networkRef.current?.channel !== channel) return
      setOnline(current => ({
        ...current,
        phase: 'error',
        error: 'Room not found. Check the code and make sure the host is connected.',
      }))
      void channel.unsubscribe()
    }, 12000)
    networkRef.current = {
      client,
      channel,
      role: mode === 'host' ? 'host' : 'guest',
      playerId,
      roomCode,
      inputs: {},
      pendingActions: new Set(),
      lastInputSent: 0,
      lastSnapshotSent: 0,
      hostId: mode === 'host' ? playerId : null,
    }
    setOnline({ phase: 'connecting', roomCode, role: mode, players: [], error: '' })

    const syncPresence = async () => {
      const players = playersInPresence(channel)
      setOnline(current => ({ ...current, players }))
      const host = players.find(player => player.host)
      if (tracked) {
        const world = worldRef.current
        if (mode === 'host' && world && networkRef.current?.role === 'host') {
          const activePlayers = new Set(players.map(player => player.id))
          const disconnected = world.players.filter(player => !activePlayers.has(player.id))
          if (disconnected.length) {
            world.players = world.players.filter(player => activePlayers.has(player.id))
            for (const disconnectedPlayer of disconnected) delete networkRef.current?.inputs[disconnectedPlayer.id]
            setMessage('A player disconnected. Keep going alone.')
          }
        } else if (mode === 'join' && !host && world && networkRef.current?.role === 'guest') {
          setOnline(current => ({
            ...current,
            phase: 'error',
            error: 'The host disconnected. This co-op run has ended.',
          }))
          setMessage('The host disconnected. Leave the room to start again.')
          setStatus('disconnected')
        }
        return
      }
      if (mode === 'join' && !host) return
      if (mode === 'join' && players.length >= 2) {
        window.clearTimeout(connectionTimeout)
        setOnline(current => ({ ...current, phase: 'error', error: 'That room already has two players.' }))
        await channel.unsubscribe()
        return
      }

      tracked = true
      window.clearTimeout(connectionTimeout)
      hostId = host?.id ?? playerId
      networkRef.current.hostId = hostId
      try {
        const trackResult = await channel.track({ playerId, name, host: mode === 'host' })
        if (trackResult !== 'ok') throw new Error(`Could not join the room (${trackResult}).`)
        setRoomInUrl(roomCode)
        setOnline(current => ({ ...current, phase: 'waiting', role: mode, players: playersInPresence(channel), error: '' }))
      } catch (error) {
        console.error('Yellow Halls presence tracking failed:', error)
        setOnline(current => ({ ...current, error: 'Could not join the room. Try again.' }))
      }
    }

    channel.on('presence', { event: 'sync' }, () => { void syncPresence() })
    channel.on('broadcast', { event: 'player-input' }, ({ payload }) => {
      const network = networkRef.current
      if (network?.role !== 'host' || !payload || typeof payload.playerId !== 'string') return
      const world = worldRef.current
      if (!world?.players.some(player => player.id === payload.playerId && player.id !== network.playerId)) return
      if (!Array.isArray(payload.keys) || !Array.isArray(payload.actions)) return
      const allowedKeys = new Set(['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift'])
      network.inputs[payload.playerId] = {
        keys: payload.keys.filter(key => allowedKeys.has(key)),
        actions: payload.actions.filter(action => action === 'e' || action === 'q'),
        angle: Number.isFinite(payload.angle) ? payload.angle : undefined,
        pitch: Number.isFinite(payload.pitch) ? Math.max(-0.3, Math.min(0.3, payload.pitch)) : undefined,
        receivedAt: performance.now(),
      }
    })
    channel.on('broadcast', { event: 'game-start' }, ({ payload }) => {
      const network = networkRef.current
      if (network?.role !== 'guest' || !isValidSnapshot(payload?.snapshot)) return
      startGame(payload.snapshot.players, 'guest', payload.snapshot)
    })
    channel.on('broadcast', { event: 'game-state' }, ({ payload }) => {
      const network = networkRef.current
      const world = worldRef.current
      if (network?.role !== 'guest' || !world || !isValidSnapshot(payload?.snapshot)) return
      applySnapshot(world, payload.snapshot)
      if (payload.snapshot.status !== 'playing') setStatus(payload.snapshot.status)
    })
    channel.subscribe(async subscriptionStatus => {
      if (subscriptionStatus === 'SUBSCRIBED' && mode === 'host' && !tracked) {
        await syncPresence()
      } else if (['CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED'].includes(subscriptionStatus)) {
        window.clearTimeout(connectionTimeout)
        setOnline(current => ({
          ...current,
          phase: 'error',
          error: 'Could not connect to the online room. Check the Supabase settings and try again.',
        }))
        if (networkRef.current?.role === 'guest' && worldRef.current) {
          setMessage('Connection to the host was lost. Leave the room to start again.')
          setStatus('disconnected')
        }
      }
    })
  }

  const beginOnlineGame = () => {
    const network = networkRef.current
    if (!network || network.role !== 'host') return
    const players = playersInPresence(network.channel)
      .sort((first, second) => Number(second.host) - Number(first.host))
      .slice(0, 2)
      .map(player => ({ id: player.id, name: player.name }))
    if (players.length < 2) {
      setOnline(current => ({ ...current, error: 'Wait for another player to join before starting.' }))
      return
    }
    startGame(players, 'host')
    sendRealtime(network.channel, 'game-start', {
      snapshot: createSnapshot(worldRef.current, 'playing'),
    })
  }

  const leaveRoom = async () => {
    const channel = networkRef.current?.channel
    networkRef.current = null
    if (channel) await channel.unsubscribe()
    const url = new URL(window.location.href)
    url.searchParams.delete('room')
    window.history.replaceState({}, '', url)
    setOnline({ phase: 'idle', roomCode: '', role: null, players: [], error: '' })
  }

  const copyRoomLink = async () => {
    try {
      const url = new URL(window.location.href)
      url.searchParams.set('room', online.roomCode)
      await navigator.clipboard.writeText(url.toString())
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch (error) {
      console.error('Could not copy the Yellow Halls invite link:', error)
      setOnline(current => ({ ...current, error: 'Could not copy the link. Share the room code instead.' }))
    }
  }

  useEffect(() => {
    if (status !== 'playing') return undefined
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!ctx) return undefined

    let frameId
    let previousTime = 0
    const resizeCanvas = () => {
      const { width, height } = canvas.getBoundingClientRect()
      if (!width || !height) return
      const pixelRatio = Math.min(window.devicePixelRatio || 1, 2, 2560 / width, 1440 / height)
      const renderWidth = Math.round(width * pixelRatio)
      const renderHeight = Math.round(height * pixelRatio)
      if (canvas.width !== renderWidth || canvas.height !== renderHeight) {
        canvas.width = renderWidth
        canvas.height = renderHeight
      }
    }
    resizeCanvas()
    const resizeObserver = new ResizeObserver(resizeCanvas)
    resizeObserver.observe(canvas)
    window.addEventListener('resize', resizeCanvas)
    const noiseCanvas = document.createElement('canvas')
    noiseCanvas.width = 96
    noiseCanvas.height = 96
    const noiseContext = noiseCanvas.getContext('2d')
    const noise = noiseContext.createImageData(noiseCanvas.width, noiseCanvas.height)
    for (let i = 0; i < noise.data.length; i += 4) {
      const value = Math.random() * 255
      noise.data[i] = value
      noise.data[i + 1] = value
      noise.data[i + 2] = value
      noise.data[i + 3] = 40
    }
    noiseContext.putImageData(noise, 0, 0)
    worldRef.current.noisePattern = ctx.createPattern(noiseCanvas, 'repeat')
    const monster = new Image()
    monster.onload = () => { if (worldRef.current) worldRef.current.enemyWalkSprites = monster }
    monster.onerror = () => console.error('Failed to load the monster walking sprites.')
    monster.src = monsterWalkSprites
    const wallpaper = new Image()
    wallpaper.onload = () => { if (worldRef.current) worldRef.current.wallpaper = wallpaper }
    wallpaper.onerror = () => console.error('Failed to load the Backrooms wallpaper.')
    wallpaper.src = wallpaperImage
    const keyDown = event => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(event.key)) event.preventDefault()
      if (event.repeat) return
      const key = event.key.toLowerCase()
      if (key === 'e' || key === 'q') event.preventDefault()
      pressedRef.current.add(key)
      if ((key === 'e' || key === 'q') && networkRef.current?.role === 'guest') {
        networkRef.current.pendingActions.add(key)
      }
    }
    const keyUp = event => pressedRef.current.delete(event.key.toLowerCase())
    const clearPressed = () => {
      pressedRef.current.clear()
      networkRef.current?.pendingActions.clear()
    }
    window.addEventListener('keydown', keyDown)
    window.addEventListener('keyup', keyUp)
    window.addEventListener('blur', clearPressed)

    const tick = time => {
      const world = worldRef.current
      if (!world) return
      const delta = Math.min((time - previousTime) / 1000 || 0, 0.05)
      previousTime = time
      const pressed = pressedRef.current
      const player = world.player
      const network = networkRef.current
      if (network?.role === 'guest') {
        if (time - network.lastInputSent >= 50) {
          const actions = [...network.pendingActions]
          network.pendingActions.clear()
          network.lastInputSent = time
          sendRealtime(network.channel, 'player-input', {
            playerId: network.playerId,
            keys: [...pressed].filter(key => ['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift'].includes(key)),
            actions,
            angle: player.angle,
            pitch: player.pitch,
          })
        }
      } else {
        let nextStatus = 'playing'
        const now = performance.now()
        for (const currentPlayer of world.players) {
          const isLocalPlayer = currentPlayer.id === network?.playerId || !network
          const remoteInput = isLocalPlayer ? null : network.inputs[currentPlayer.id]
          const remoteFresh = remoteInput && now - remoteInput.receivedAt < 1200
          const keys = new Set(isLocalPlayer ? pressed : remoteFresh ? remoteInput.keys : [])
          const actions = isLocalPlayer
            ? [ ...(pressed.delete('e') ? ['e'] : []), ...(pressed.delete('q') ? ['q'] : []) ]
            : remoteFresh ? remoteInput.actions : []
          if (!isLocalPlayer && remoteInput) remoteInput.actions = []
          if (remoteFresh) {
            if (Number.isFinite(remoteInput.angle)) currentPlayer.angle = remoteInput.angle
            if (Number.isFinite(remoteInput.pitch)) currentPlayer.pitch = remoteInput.pitch
          }

          if (keys.has('arrowleft')) currentPlayer.angle -= 2.2 * delta
          if (keys.has('arrowright')) currentPlayer.angle += 2.2 * delta
          const forward = Number(keys.has('w') || keys.has('arrowup')) - Number(keys.has('s') || keys.has('arrowdown'))
          const strafe = Number(keys.has('d')) - Number(keys.has('a'))
          const sprinting = keys.has('shift') && currentPlayer.stamina > 0
          const moveSpeed = 2.15 * (sprinting ? 2 : 1) * delta
          const moveX = (Math.cos(currentPlayer.angle) * forward + Math.cos(currentPlayer.angle + Math.PI / 2) * strafe) * moveSpeed
          const moveY = (Math.sin(currentPlayer.angle) * forward + Math.sin(currentPlayer.angle + Math.PI / 2) * strafe) * moveSpeed
          if (!isWall(currentPlayer.x + moveX + Math.sign(moveX) * 0.18, currentPlayer.y)) currentPlayer.x += moveX
          if (!isWall(currentPlayer.x, currentPlayer.y + moveY + Math.sign(moveY) * 0.18)) currentPlayer.y += moveY
          currentPlayer.stamina = Math.max(0, Math.min(100, currentPlayer.stamina + (sprinting ? -18 : 15) * delta))

          if (actions.includes('e')) {
            const drink = findAimedEnergyDrink(world, canvas.width, canvas.height, time, currentPlayer)
            if (drink) {
              drink.collected = true
              currentPlayer.energyDrinkCount++
              if (isLocalPlayer) setMessage('Energy drink collected. Press Q to refill stamina.')
            } else if (isLocalPlayer) setMessage('Aim the center dot at a can, then press E.')
          }
          if (actions.includes('q')) {
            if (currentPlayer.energyDrinkCount > 0 && currentPlayer.stamina < 100) {
              currentPlayer.energyDrinkCount--
              currentPlayer.stamina = 100
              if (isLocalPlayer) setMessage('Stamina refilled.')
            } else if (isLocalPlayer) {
              setMessage(currentPlayer.energyDrinkCount === 0
                ? 'You do not have an energy drink.'
                : 'Your stamina is already full.')
            }
          }
        }

        for (const currentPlayer of world.players) {
          if (world.keys.some(key => !key.collected && Math.hypot(currentPlayer.x - key.x - 0.5, currentPlayer.y - key.y - 0.5) < 0.48)) {
            const key = world.keys.find(item => !item.collected && Math.hypot(currentPlayer.x - item.x - 0.5, currentPlayer.y - item.y - 0.5) < 0.48)
            if (key) key.collected = true
            if (currentPlayer.id === player.id) setMessage('Key found. Keep moving.')
          }
        }
        const updatedKeyCount = world.keys.filter(key => key.collected).length
        if (updatedKeyCount !== keyCountRef.current) {
          keyCountRef.current = updatedKeyCount
          setKeyCount(updatedKeyCount)
        }
        setEnergyDrinkCount(player.energyDrinkCount)
        if (time - world.lastStaminaUpdate >= 100) {
          setStamina(player.stamina)
          world.lastStaminaUpdate = time
        }

        const target = world.players.reduce((nearest, currentPlayer) => (
          Math.hypot(currentPlayer.x - world.enemy.x, currentPlayer.y - world.enemy.y)
            < Math.hypot(nearest.x - world.enemy.x, nearest.y - world.enemy.y)
            ? currentPlayer
            : nearest
        ), world.players[0])
        if (time - world.lastEnemyMove > monsterStepInterval) {
          world.enemyMoveFrom = { ...world.enemy }
          world.enemyMoveTo = findEnemyStep(world.enemy, target)
          world.lastEnemyMove = time
        }
        const enemyProgress = Math.min(1, Math.max(0, (time - world.lastEnemyMove) / monsterStepDuration))
        world.enemyMoving = enemyProgress < 1 && Math.hypot(
          world.enemyMoveTo.x - world.enemyMoveFrom.x,
          world.enemyMoveTo.y - world.enemyMoveFrom.y,
        ) > 0
        world.enemy.x = world.enemyMoveFrom.x + (world.enemyMoveTo.x - world.enemyMoveFrom.x) * enemyProgress
        world.enemy.y = world.enemyMoveFrom.y + (world.enemyMoveTo.y - world.enemyMoveFrom.y) * enemyProgress
        if (world.players.some(currentPlayer => Math.hypot(currentPlayer.x - world.enemy.x, currentPlayer.y - world.enemy.y) < 0.5)) {
          setMessage('')
          nextStatus = 'caught'
        } else if (
          updatedKeyCount === startingKeys.length
          && world.players.some(currentPlayer => Math.hypot(currentPlayer.x - exit.x - 0.5, currentPlayer.y - exit.y - 0.5) < 0.55)
        ) {
          setMessage('')
          nextStatus = 'won'
        }

        if (network?.role === 'host' && time - network.lastSnapshotSent >= 100) {
          network.lastSnapshotSent = time
          sendRealtime(network.channel, 'game-state', {
            snapshot: createSnapshot(world, nextStatus),
          })
        }
        if (nextStatus !== 'playing') setStatus(nextStatus)
      }

      drawScene(ctx, world, time)
      frameId = window.requestAnimationFrame(tick)
    }
    frameId = window.requestAnimationFrame(tick)

    return () => {
      window.cancelAnimationFrame(frameId)
      resizeObserver.disconnect()
      window.removeEventListener('resize', resizeCanvas)
      window.removeEventListener('keydown', keyDown)
      window.removeEventListener('keyup', keyUp)
      window.removeEventListener('blur', clearPressed)
      pressedRef.current.clear()
    }
  }, [status])

  useEffect(() => () => {
    const channel = networkRef.current?.channel
    networkRef.current = null
    if (channel) void channel.unsubscribe()
  }, [])

  const holdControl = key => ({
    onPointerDown: event => {
      event.preventDefault()
      event.currentTarget.setPointerCapture(event.pointerId)
      pressedRef.current.add(key)
    },
    onPointerUp: () => pressedRef.current.delete(key),
    onPointerCancel: () => pressedRef.current.delete(key),
    onLostPointerCapture: () => pressedRef.current.delete(key),
  })

  const replayGame = () => {
    const network = networkRef.current
    if (network?.role === 'host') beginOnlineGame()
    else if (!network) startGame()
  }

  return (
    <section className="monster-game" aria-label="Exit the Backrooms game">
      <div className="monster-hud">
        <span className="monster-game-title">EXIT THE BACKROOMS</span>
        <div className="monster-hud-right">
          {online.phase === 'playing' && <span className="monster-room-label">ONLINE CO-OP · {online.roomCode}</span>}
          <span className="monster-key-count" aria-live="polite">✦ {keyCount} / 3 KEYS</span>
        </div>
      </div>

      <div className="monster-viewport">
        <canvas
          ref={canvasRef}
          width={canvasWidth}
          height={canvasHeight}
          aria-label="First-person view inside a yellow maze"
          onPointerDown={event => {
            dragRef.current = { x: event.clientX, y: event.clientY }
            event.currentTarget.setPointerCapture(event.pointerId)
          }}
          onPointerMove={event => {
            if (dragRef.current === null || status !== 'playing') return
            const movementX = event.clientX - dragRef.current.x
            const movementY = event.clientY - dragRef.current.y
            dragRef.current = { x: event.clientX, y: event.clientY }
            if (worldRef.current) {
              const player = worldRef.current.player
              player.angle += movementX * 0.005
              player.pitch = Math.max(-0.3, Math.min(0.3, player.pitch + movementY * 0.003))
            }
          }}
          onPointerUp={() => { dragRef.current = null }}
          onPointerCancel={() => { dragRef.current = null }}
        />

        <div
          className="monster-stamina"
          role="progressbar"
          aria-label="Sprint stamina"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(stamina)}
        >
          <span>STAMINA</span>
          <div className="monster-stamina-track">
            <div className="monster-stamina-fill" style={{ width: `${stamina}%` }} />
          </div>
          <span className="monster-cans-count" aria-live="polite">CANS {energyDrinkCount}</span>
        </div>

        {status === 'intro' && (
          <div className="monster-overlay">
            <div className="monster-intro-card">
              <img src={monsterImage} alt="An animated black monster waiting in a yellow hallway" />
              <div className="monster-intro-copy">
                <span className="monster-eyebrow">A GAMEVERSE ORIGINAL</span>
                <h2>Exit the Backrooms</h2>
                <p>Find three keys, escape together, and don’t let the monster catch either of you.</p>
                {online.phase === 'idle' || online.phase === 'error' ? (
                  <div className="monster-online-options">
                    <button
                      className="btn-primary"
                      onClick={() => {
                        if (networkRef.current) void leaveRoom()
                        startGame()
                      }}
                    >
                      Play solo
                    </button>
                    <div className="monster-online-divider">ONLINE CO-OP</div>
                    <button className="btn-secondary" onClick={() => connectRoom('host')}>Create room</button>
                    <form
                      className="monster-join-form"
                      onSubmit={event => {
                        event.preventDefault()
                        void connectRoom('join', roomCodeInput)
                      }}
                    >
                      <input
                        aria-label="Room code"
                        autoComplete="off"
                        maxLength={8}
                        onChange={event => setRoomCodeInput(event.target.value.toUpperCase())}
                        placeholder="8-character room code"
                        value={roomCodeInput}
                      />
                      <button className="btn-secondary" type="submit">Join</button>
                    </form>
                    {!isSupabaseConfigured && (
                      <small className="monster-config-hint">
                        Supabase is not configured, so rooms work locally between tabs in this browser.
                      </small>
                    )}
                  </div>
                ) : (
                  <div className="monster-room-panel">
                    <span className="monster-online-divider">
                      {online.phase === 'connecting' ? 'CONNECTING TO ROOM' : 'ONLINE CO-OP ROOM'}
                    </span>
                    {online.roomCode && (
                      <>
                        <strong className="monster-room-code">{online.roomCode}</strong>
                        <button className="btn-secondary" onClick={() => void copyRoomLink()}>
                          {copied ? 'Link copied' : 'Copy invite link'}
                        </button>
                      </>
                    )}
                    <ul className="monster-player-list" aria-live="polite">
                      {online.players.map(player => (
                        <li key={player.id}>
                          <span>{player.name}</span>
                          <span>{player.host ? 'HOST' : 'PLAYER'}</span>
                        </li>
                      ))}
                      {online.players.length < 2 && <li key="waiting-player"><span>Waiting for another player…</span></li>}
                    </ul>
                    {online.role === 'host' && (
                      <button
                        className="btn-primary"
                        disabled={online.players.length < 2 || online.phase !== 'waiting'}
                        onClick={beginOnlineGame}
                      >
                        Start co-op run
                      </button>
                    )}
                    {online.role === 'join' && <small>Connected. The host will start the run.</small>}
                    <button className="btn-secondary" onClick={() => void leaveRoom()}>Leave room</button>
                  </div>
                )}
                {online.error && <small className="monster-online-error" role="alert">{online.error}</small>}
                <small>WASD to move · Shift to sprint · E collect can · Q drink · drag to look around</small>
              </div>
            </div>
          </div>
        )}

        {(status === 'caught' || status === 'won' || status === 'disconnected') && (
          <div className="monster-overlay">
            <div className="monster-end-card">
              {status === 'caught' && <img src={monsterImage} alt="The animated black monster has caught you in the maze" />}
              <span className="monster-eyebrow">
                {status === 'disconnected' ? 'HOST DISCONNECTED' : status === 'won' ? 'YOU ESCAPED' : 'IT FOUND YOU'}
              </span>
              <h2>{status === 'disconnected' ? 'Connection lost.' : status === 'won' ? 'Back to the light.' : 'Lost in the halls.'}</h2>
              <p>{status === 'won'
                ? (networkRef.current ? 'Your team found every key and made it out.' : 'You found every key and made it out.')
                : status === 'disconnected'
                  ? 'The host left the room. You can leave and create a new run.'
                  : `You found ${keyCount} of 3 keys. The halls are still waiting.`}</p>
              {networkRef.current?.role === 'guest' && status !== 'disconnected' ? (
                <button className="btn-primary" disabled>Waiting for the host to restart…</button>
              ) : status !== 'disconnected' ? (
                <button className="btn-primary" onClick={replayGame}>Play again</button>
              ) : null}
              {networkRef.current && <button className="btn-secondary" onClick={() => void leaveRoom()}>Leave room</button>}
            </div>
          </div>
        )}

        {status === 'playing' && message && <div className="monster-toast" role="status">{message}</div>}

        {status === 'playing' && (
          <div className="monster-touch-controls" aria-label="Touch controls">
            <button aria-label="Move forward" {...holdControl('w')}>▲</button>
            <div className="monster-touch-row">
              <button aria-label="Turn left" {...holdControl('arrowleft')}>◀</button>
              <button aria-label="Move backward" {...holdControl('s')}>▼</button>
              <button aria-label="Turn right" {...holdControl('arrowright')}>▶</button>
            </div>
          </div>
        )}
      </div>

      <p className="monster-controls-hint">
        WASD to move <span>·</span> Shift to sprint <span>·</span> E collect can <span>·</span> Q drink <span>·</span> ← → to turn and drag to look <span>·</span> find every key, then reach the green exit
      </p>
    </section>
  )
}

export default MonsterMaze
