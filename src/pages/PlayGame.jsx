import { useParams, Link, useNavigate } from 'react-router-dom'
import { useState, useEffect, useRef } from 'react'
import LocalGame from '../components/LocalGame'
import { localGames } from '../data/localGames'

function PlayGame() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [game, setGame] = useState(null)
  const gameContainerRef = useRef(null)

  useEffect(() => {
    const localGame = localGames.find(item => item.id === id)
    if (localGame) {
      setGame(localGame)
      return
    }
    // Retrieve game data from localStorage
    const savedGames = localStorage.getItem('gameverse_games')
    if (savedGames) {
      const parsed = JSON.parse(savedGames)
      const foundGame = parsed.find(g => g.id === id)
      if (foundGame) {
        setGame(foundGame)
        return
      }
    }
    // If game not found, go back home
    navigate('/')
  }, [id, navigate])

  const toggleFullscreen = () => {
    const element = gameContainerRef.current
    if (!element) return
    if (element.requestFullscreen) {
      element.requestFullscreen()
    } else if (element.webkitRequestFullscreen) { /* Safari */
      element.webkitRequestFullscreen()
    } else if (element.msRequestFullscreen) { /* IE11 */
      element.msRequestFullscreen()
    }
  }

  if (!game) return <div className="page-container"><div className="spinner" /></div>

  return (
    <div className="page-container" style={{ display: 'flex', flexDirection: 'column', height: '100vh', padding: '72px 0 0 0' }}>
      
      {/* Top Bar */}
      <div style={{
        padding: '16px 24px',
        background: 'var(--color-navy-900)',
        borderBottom: '1px solid rgba(74, 140, 199, 0.1)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
          <Link to="/" style={{ color: '#94a3b8', textDecoration: 'none', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontSize: '1.2rem' }}>←</span> Back
          </Link>
          <div style={{ width: '1px', height: '24px', background: 'rgba(74, 140, 199, 0.2)' }} />
          <h1 style={{ fontFamily: 'var(--font-heading)', fontSize: '1.2rem', fontWeight: 700, color: 'white' }}>
            {game.title}
          </h1>
        </div>

        <div style={{ display: 'flex', gap: '8px' }}>
          {!game.type && game.url && (
            <a
              href={game.gamePageUrl || game.url}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-secondary"
              style={{ padding: '8px 16px', fontSize: '0.9rem', textDecoration: 'none' }}
            >
              ↗ Open Game Site
            </a>
          )}
          <button onClick={toggleFullscreen} className="btn-secondary" style={{ padding: '8px 16px', fontSize: '0.9rem' }}>
            ⛶ Fullscreen
          </button>
        </div>
      </div>

      {/* Game Iframe Container */}
      <div ref={gameContainerRef} style={{ flex: 1, position: 'relative', background: '#000' }}>
        {game.type ? (
          <LocalGame type={game.type} />
        ) : (
          <iframe
            src={game.url}
            title={game.title}
            style={{ width: '100%', height: '100%', border: 'none' }}
            allow="fullscreen; accelerometer; camera; clipboard-read; clipboard-write; screen-wake-lock; speaker-selection; web-share; geolocation; gyroscope; microphone; xr-spatial-tracking; autoplay; encrypted-media; picture-in-picture; payment; publickey-credentials-get; publickey-credentials-create; storage-access; attribution-reporting; browsing-topics"
            referrerPolicy="origin"
            allowFullScreen
          />
        )}
      </div>

    </div>
  )
}

export default PlayGame
