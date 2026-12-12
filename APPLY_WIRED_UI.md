# Apply the wired UI

Because of size limits during automated push, the fully wired `App.tsx` is provided as a project artifact:

1. **src_App_WIRED.tsx** → copy to `src/App.tsx`
2. **src_style_COMPLETE.css** → copy to `src/style.css`

Or restore the previous App from git and follow HOW_TO_WIRE_AI_PANELS.md.

```bash
git show 2e4e465:src/App.tsx > src/App.tsx
# then apply the wiring steps in HOW_TO_WIRE_AI_PANELS.md
```

After applying, generate a V8 engine and open the **AI Inspector** and **Testing Console** tabs on the right.
