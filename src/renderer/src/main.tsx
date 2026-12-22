import '@fontsource-variable/inter'
import '@fontsource-variable/jetbrains-mono'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import './styles/theme.css'
import './styles/app.css'
import './styles/notes.css'
import './styles/markdown.css'
import './styles/todos.css'
import './styles/directory.css'
import './styles/tools.css'
import './styles/issues.css'

import { FloatingTimer } from './tools/FloatingTimer'
import { ReminderAlert } from './tools/ReminderAlert'

// The floating Pomodoro timer is a separate, tiny window (#float)
// …and so is the reminder alert (#alert)
createRoot(document.getElementById('root')!).render(location.hash === '#float' ? <FloatingTimer /> : location.hash === '#alert' ? <ReminderAlert /> : <App />)
