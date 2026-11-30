import { Suspense } from 'react'
import { lazyWithReload } from './shared/utils/lazyWithReload'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import TopBar from './shared/components/TopBar'
import NotFound from './shared/components/NotFound'

const KnowledgeApp = lazyWithReload(() => import('@knowledge/App'))
const QuizApp = lazyWithReload(() => import('@quiz/App'))
const InterviewApp = lazyWithReload(() => import('@interview/App'))

function LoadingScreen() {
  return (
    <div style={{
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      height: '100vh',
      background: '#09090b',
      color: '#71717a',
      fontFamily: 'Inter, sans-serif',
      fontSize: '14px',
    }}>
      Loading...
    </div>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <TopBar />
      <Suspense fallback={<LoadingScreen />}>
        <Routes>
          <Route path="/" element={<Navigate to="/knowledge" replace />} />
          <Route path="/knowledge/*" element={<KnowledgeApp />} />
          <Route path="/quiz/*" element={<QuizApp />} />
          <Route path="/interview/*" element={<InterviewApp />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  )
}
