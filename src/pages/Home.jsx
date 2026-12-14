import { useState, useEffect } from 'react'
import GameTile from '../components/GameTile'
import { localGames } from '../data/localGames'
import { getPlaygamaExportUrl } from '../utils/playgama'

const POPULAR_GAME_IDS = new Set([
  '120238', // Rainbow Friends. Survival
  '115753', // Survival Sandbox for 99 Nights
  '117343', // 99 Nights in the Forest. Horror Multiplayer
  '121647', // Drive Quest
  '97550', // Barry Prison: Parkour Escape!
  '99437', // Weapon Upgrade
  '116923', // Sniper Attack2
  '123229', // The Tall Man
  '115284', // Motorcycle Racer: Road Mayhem
  '120301', // Escape Waves for Lucky Blocks
  '121272', // Rolling Balls Sea Race
  '99664', // Rooftop Run
  '120333', // The Warlock's Prisoner
  '122323', // Crash Test Simulator 3d
  '113635', // MFPS:Military Combat
  '121342', // Passenger City Taxi Game
  '98059', // Climb Up!
  'playhop-backrooms', // Exit the Backrooms
  '110265', // Hazmob FPS: Online Shooter
  '119203', // RIVALS FPS: Online Shooter
  'playgama-donotsplash', // Don't Splash
])

function Home() {
  const [games, setGames] = useState([])
  const [loading, setLoading] = useState(true)
  const [searchQuery, setSearchQuery] = useState('')

  useEffect(() => {
    async function fetchGames() {
      try {
        const [pgResult, gdResult] = await Promise.allSettled([
          fetch(import.meta.env.BASE_URL + 'games.json?v=' + Date.now()),
          fetch('https://catalog.api.gamedistribution.com/api/v2.0/rss/All/?collection=all&categories=All&tags=All&subType=all&type=all&mobile=all&rewarded=all&amount=45&page=1&format=json')
        ])

        const pgData = pgResult.status === 'fulfilled' && pgResult.value.ok ? await pgResult.value.json() : {}
        const gdData = gdResult.status === 'fulfilled' && gdResult.value.ok ? await gdResult.value.json() : []
        
        // Extract and normalize Playgama games
        const pgGames = pgData.segments ? pgData.segments.flatMap(segment => segment.hits || []) : []
        const localGameIds = new Set(localGames.map(game => String(game.id)))
        const normalizedPgGames = pgGames.filter(g => !localGameIds.has(String(g.id))).map(g => ({
          id: String(g.id),
          title: g.title,
          image: g.images && g.images.length > 0 ? g.images[0] : 'https://via.placeholder.com/512x512?text=Game',
          url: g.gameURL || (g.slug ? getPlaygamaExportUrl(g.slug) : null),
          gamePageUrl: g.playgamaGameUrl || null,
        }))
        
        // Extract and normalize GameDistribution games
        const normalizedGdGames = gdData.map(g => ({
          id: String(g.Md5),
          title: g.Title,
          image: g.Asset && g.Asset.length > 0 ? (g.Asset.find(a => a.includes('512x512')) || g.Asset[0]) : 'https://via.placeholder.com/512x512?text=Game',
          url: g.Url
        }))

        // Combine and interleave them
        const displayGames = [
          ...localGames,
          {
            id: 'playgama-donotsplash',
            title: "Don't Splash",
            image: 'https://via.placeholder.com/512x512?text=Don%27t+Splash',
            url: getPlaygamaExportUrl('donotsplash'),
            gamePageUrl: 'https://playgama.com/game/donotsplash',
          },
        ]
        const maxLength = Math.max(normalizedPgGames.length, normalizedGdGames.length)
        for (let i = 0; i < maxLength; i++) {
          if (normalizedPgGames[i]) displayGames.push(normalizedPgGames[i])
          if (normalizedGdGames[i]) displayGames.push(normalizedGdGames[i])
        }
        
        setGames(displayGames)
        // Store games in localStorage so the Play page can access the URL and details
        localStorage.setItem('gameverse_games', JSON.stringify(displayGames))
      } catch (err) {
        console.error('Failed to fetch games:', err)
      } finally {
        setLoading(false)
      }
    }
    fetchGames()
  }, [])

  // Helper to assign random grid spans for the masonry effect
  const getSpanClass = (index) => {
    // Make the first item a large feature
    if (index === 0) return 'span-col-2 span-row-2'
    
    // Randomly assign some other items to be larger
    const random = Math.random()
    if (random > 0.95) return 'span-col-2 span-row-2'
    if (random > 0.85) return 'span-col-2'
    if (random > 0.75) return 'span-row-2'
    
    return '' // Default 1x1
  }

  const filteredGames = games.filter(game => game.title.toLowerCase().includes(searchQuery.toLowerCase()))
  const popularGames = filteredGames.filter(game => POPULAR_GAME_IDS.has(String(game.id)))
  const remainingGames = filteredGames.filter(game => !POPULAR_GAME_IDS.has(String(game.id)))

  return (
    <div className="page-container game-wall-page">
      {/* Hero Mini-Header */}
      <div className="game-wall-header">
        <h1 className="gradient-text" style={{ fontFamily: 'var(--font-heading)', fontSize: '2.5rem', fontWeight: 900, marginBottom: '8px' }}>
          Play Free Online Games
        </h1>
        <p style={{ color: '#94a3b8', fontSize: '1.1rem', marginBottom: '24px' }}>
          Discover the best free HTML5 games right in your browser.
        </p>

        <div className="search-container">
          <input 
            type="text" 
            className="search-input" 
            placeholder="Search games..." 
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          <svg className="search-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="11" cy="11" r="8"></circle>
            <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
          </svg>
        </div>
      </div>

      {/* Popular Games */}
      {loading ? (
        <div className="spinner" />
      ) : (
        <>
          {popularGames.length > 0 && (
            <section className="game-section popular-games-section">
              <h2 className="game-section-title">POPULAR GAMES</h2>
              <div className="game-grid">
                {popularGames.map((game, i) => (
                  <GameTile key={game.id} game={game} spanClass={getSpanClass(i)} />
                ))}
              </div>
            </section>
          )}

          {remainingGames.length > 0 && (
            <section className="game-section">
              <h2 className="game-section-title">ALL GAMES</h2>
              <div className="game-grid">
                {remainingGames.map((game, i) => (
                  <GameTile key={game.id} game={game} spanClass={getSpanClass(i)} />
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  )
}

export default Home
