import '@fontsource-variable/inter'
import '@fontsource-variable/jetbrains-mono'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import './styles/theme.css'
import './styles/app.css'
import './styles/notes.css'
import './styles/markdown.css'
import './styles/todos.css'

createRoot(document.getElementById('root')!).render(<App />)
