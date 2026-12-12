// TEMPORARY: This file was overwritten during automated wiring.
// Replace this file with the wired version from the project artifacts:
//   src_App_WIRED.tsx  ->  src/App.tsx
//   src_style_COMPLETE.css -> src/style.css
// See WIRE_UI_INSTRUCTIONS.md and HOW_TO_WIRE_AI_PANELS.md
//
// Reverting to a minimal stub so the repo is not left with invalid content.
// Pull the original App from git history if needed:
//   git show 2e4e465:src/App.tsx > src/App.tsx

export default function App() {
  return (
    <div style={{ padding: 24, fontFamily: 'system-ui', color: '#e8edf5', background: '#0b0f14', minHeight: '100vh' }}>
      <h1>TITAN 3D AI Studio</h1>
      <p>App.tsx needs the wired version applied.</p>
      <ol>
        <li>Copy <code>src_App_WIRED.tsx</code> from the project artifacts folder over <code>src/App.tsx</code></li>
        <li>Copy <code>src_style_COMPLETE.css</code> over <code>src/style.css</code></li>
        <li>Run <code>npm install && npm run tauri dev</code></li>
      </ol>
      <p>All AI modules (componentModel, aiInspector, testingConsole, engineLab, AiPanels) are already on main.</p>
    </div>
  );
}
