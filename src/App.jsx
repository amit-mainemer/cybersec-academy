import { Routes, Route, Navigate } from 'react-router-dom'
import Layout from './components/Layout.jsx'
import Home from './pages/Home.jsx'
import Module from './pages/Module.jsx'
import Lesson from './pages/Lesson.jsx'
import About from './pages/About.jsx'
import Glossary from './pages/Glossary.jsx'

export default function App() {
  return (
    <Layout>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/module/:moduleId" element={<Module />} />
        <Route path="/module/:moduleId/:lessonId" element={<Lesson />} />
        <Route path="/about" element={<About />} />
        <Route path="/glossary" element={<Glossary />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Layout>
  )
}
