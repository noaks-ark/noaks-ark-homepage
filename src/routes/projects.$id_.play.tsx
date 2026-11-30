import { createFileRoute } from '@tanstack/react-router'
import { projects } from '../data/projects'
import { Item, Menu, Reveal, Screen, Typed } from '../terminal'

export const Route = createFileRoute('/projects/$id_/play')({ component: PlayPage })

// SavemissX is the only game so far, so its controls and level notes live here.
const CONTROLS = [
  ['a/d', 'move'],
  ['space', 'jump'],
  ['arrows', 'attack'],
  ['shift', 'grab vines'],
  ['r', 'rage, when full'],
]
// List dashes are written into the text: the CRT painter draws no bullets.
const BROKEN_LEVELS = ['TESTLEVEL', 'LEVEL 4', 'LEVEL 6']

// The games need a keyboard, so phones and tablets get a note instead.
const touchOnly = window.matchMedia('(hover: none) and (pointer: coarse)').matches

/**
 * Runs a project's game build in an iframe between two columns of notes. The CRT
 * engine copies the game's canvas each frame (see liveSources in painter.ts).
 *
 * The keyboard belongs to whichever document has focus. The game takes it as
 * soon as it has loaded, Escape inside the game gives it back to the site
 * (see public/games/savemissx/index.html), and a click on the game takes it
 * again.
 */
function PlayPage() {
  const { id } = Route.useParams()
  const project = projects.find((p) => p.mediaName === id)
  const back = `/projects/${id}`

  if (!project?.game) {
    return (
      <Screen>
        <Typed as="h1">{`No game for: ${id}`}</Typed>
        <Menu>
          <Item to={project ? back : '/projects'}>Back</Item>
        </Menu>
      </Screen>
    )
  }

  if (touchOnly) {
    return (
      <Screen>
        <Typed as="h1">{project.title}</Typed>
        <Typed as="p">This game needs a keyboard. Try it on a computer.</Typed>
        <Menu>
          <Item to={back}>Back</Item>
        </Menu>
      </Screen>
    )
  }

  return (
    <Screen className="play">
      <div className="side">
        {CONTROLS.map(([key, action]) => (
          <Reveal key={key} as="p" className="hint">
            <span className="key">{key}</span> {action}
          </Reveal>
        ))}
        <Reveal as="p" className="hint gap">
          esc leaves the game
        </Reveal>
        <Reveal as="p" className="hint">
          click returns to it
        </Reveal>
        <Menu>
          <Item to={back}>Back</Item>
        </Menu>
      </div>

      {/* Not a <Reveal>: a hidden iframe cannot take focus. */}
      <div className="game" data-line="">
        <iframe src={project.game} title={project.title} onLoad={(e) => e.currentTarget.focus()} />
      </div>

      <div className="side">
        <Reveal as="p" className="warn">
          Warning
        </Reveal>
        <Reveal as="p" className="hint">
          These levels are broken and crash the game:
        </Reveal>
        {BROKEN_LEVELS.map((level) => (
          <Reveal key={level} as="p" className="hint">
            - {level}
          </Reveal>
        ))}
        <Reveal as="p" className="hint gap">
          Recommended: levels 3 and 11. They are the most fleshed out.
        </Reveal>
      </div>
    </Screen>
  )
}
