import { Navigate, Route, Routes } from 'react-router'
import { games } from './games/registry'
import { WerewolfPage } from './games/werewolf/WerewolfPage'
import { Home } from './pages/Home/Home'
import { RoomPage } from './rooms/RoomPage'
import { ThemeToggle } from './ui/ThemeToggle'
import { Toaster } from './ui/Toaster'

export function App() {
  return (
    <>
      <Routes>
        <Route path="/" element={<Home games={games} />} />
        <Route path="/werewolf" element={<WerewolfPage />} />
        <Route path="/:game/room/:code" element={<RoomPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <ThemeToggle />
      <Toaster />
    </>
  )
}
