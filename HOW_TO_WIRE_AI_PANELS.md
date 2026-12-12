# How to wire the AI panels into the TITAN UI

The modules are ready on `main`. To see **AI Inspector** and **Testing Console** inside the app:

## 1. Import in `src/App.tsx`

Near the other imports add:

```ts
import { AiInspectorPanel, TestingConsolePanel } from './AiPanels';
import type { TitanAssembly } from './componentModel';
```

## 2. Keep a reference to the current assembly

When you create an engine, store the assembly:

```ts
// inside makeEngine or when rebuilding an engine asset:
const { group, assembly } = createEngineModelWithAssembly(prompt);
// store assembly in React state, e.g.
setCurrentAssembly(assembly);
// and attach group as before
```

Add state:

```ts
const [currentAssembly, setCurrentAssembly] = useState<TitanAssembly | null>(null);
```

## 3. Add two right-panel tabs

Where the right-side tab buttons are rendered (the list that includes `Properties`, `AI Assistant`, …), add:

```ts
['Properties', 'AI Inspector', 'Testing Console', 'AI Assistant', 'Node Editor']
```

## 4. Render the panels

Next to the existing `{rightTab==='AI Assistant'&& …}` block, add:

```tsx
{rightTab==='AI Inspector' && (
  <AiInspectorPanel assembly={currentAssembly} />
)}
{rightTab==='Testing Console' && (
  <TestingConsolePanel
    assembly={currentAssembly}
    engineFault={engineFault}
    engineRpm={engineRpm}
    pistonCount={/* from group.userData.pistonCount or 8 */ 8}
    engineType={/x\s*24/i.test(prompt) ? 'X24' : 'V8'}
  />
)}
```

## 5. Optional CSS (append to `src/style.css`)

```css
.ai-panel { padding: 8px 10px; font-size: 12px; }
.ai-panel h3 { margin: 0 0 8px; }
.ai-panel h4 { margin: 12px 0 6px; font-size: 11px; opacity: 0.85; }
.missing-list, .test-list { list-style: none; padding: 0; margin: 0; }
.missing-list li, .test-list li, .component-row {
  background: rgba(255,255,255,0.04);
  border-radius: 6px;
  padding: 6px 8px;
  margin-bottom: 6px;
}
.prio-high { border-left: 3px solid #e74c3c; }
.prio-medium { border-left: 3px solid #f39c12; }
.prio-low { border-left: 3px solid #3498db; }
.test-passed { border-left: 3px solid #2ecc71; }
.test-failed { border-left: 3px solid #e74c3c; }
.test-pending { border-left: 3px solid #95a5a6; }
.role-tag {
  font-size: 10px;
  opacity: 0.7;
  margin-left: 6px;
  text-transform: uppercase;
}
```

After these changes, generate a V8/X24 engine, open the **AI Inspector** tab to see explanations + missing items, then open **Testing Console**, generate a suite, inject a fault, and Run all tests.
