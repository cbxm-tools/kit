// A runnable example of the kit's design system: a field-guide page built only from `@cbxm-tools/kit/ui`
// exports. Not part of the package. `bun run example`, then open http://localhost:3100.
import { fileURLToPath } from 'node:url';
import { createApp } from '@cbxm-tools/kit';
import { ActionBar, AnnotatedFigure, Band, BarAction, IconAction, List, ListGroup, ListRow, RangeStrip, Shell } from '@cbxm-tools/kit/ui';
import { PlateArt } from './plate.tsx';

const MONTHS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

// A typical pattern for northern temperate climates; it shifts with latitude and altitude.
const SEASON = [
  { label: 'Flowers', note: 'Apr–Jun peak', spans: [{ from: 3, to: 6, label: 'peak' }, { from: 6, to: 10, label: 'occasional', kind: 'partial' as const }] },
  { label: 'Young leaves', note: 'Mar–May', spans: [{ from: 2, to: 5, label: 'peak', tone: 'ok' as const }, { from: 8, to: 11, tone: 'ok' as const, label: 'occasional', kind: 'partial' as const }] },
  { label: 'Seed heads', note: 'May–Oct', spans: [{ from: 4, to: 7, label: 'peak', tone: 'ink' as const }, { from: 7, to: 10, tone: 'ink' as const, label: 'occasional', kind: 'partial' as const }] },
  { label: 'Roots', note: 'Sep–Nov', spans: [{ from: 8, to: 11, tone: 'warn' as const }] },
];

const NOTES = [
  {
    id: 'head',
    x: 218,
    y: 52,
    title: 'One head, many flowers',
    text: 'What looks like a single flower is a head of dozens of florets. Each yellow strap is a ray floret: a complete tiny flower with one toothed petal-like tip. The dandelion has no disc florets.',
  },
  {
    id: 'bracts',
    x: 128,
    y: 140,
    title: 'Bracts bent back',
    text: 'A ring of green bracts holds the head. The inner ones stand upright; the outer ones curl back toward the stalk. Curled-back outer bracts are how the common dandelion is told from several look-alikes.',
  },
  {
    id: 'scape',
    x: 204,
    y: 220,
    title: 'Hollow, leafless stalk',
    text: 'One unbranched stalk carries one head and has no leaves on it. It is hollow, and a broken stalk or leaf bleeds a bitter white latex.',
  },
  {
    id: 'leaves',
    x: 74,
    y: 252,
    title: 'Lobed basal leaves',
    text: 'All leaves sit in a rosette at ground level. Each is deeply cut, with the lobes pointing back toward the base, a shape the French called dent-de-lion, lion’s tooth.',
  },
  {
    id: 'root',
    x: 214,
    y: 386,
    title: 'Deep taproot',
    text: 'A single thick taproot reaches well below the rosette, stores the winter reserves, and can regrow from a fragment left in the ground.',
  },
  {
    id: 'seed',
    x: 336,
    y: 204,
    title: 'Seed on a parachute',
    text: 'Each floret becomes one seed (an achene) with a thin beak and a crown of fine white hairs, the pappus, which carries it on the wind.',
  },
];

const LOOKALIKES = [
  { name: 'Cat’s ear', latin: 'Hypochaeris radicata', stem: 'Branched, solid, with small scales' },
  { name: 'Coltsfoot', latin: 'Tussilago farfara', stem: 'Scaly, flowers before the leaves' },
  { name: 'Smooth sow thistle', latin: 'Sonchus oleraceus', stem: 'Leafy, branched, hollow' },
];

const { app } = createApp({
  name: 'field-guide-example',
  title: 'Field guide',
  migrations: fileURLToPath(new URL('./migrations', import.meta.url)),
});

app.get('/', (c) => {
  const user = c.get('user');
  const now = new Date().getMonth() + 0.5;
  return c.html(
    <Shell
      title="Common dandelion"
      tool="Field guide"
      user={user}
      palette="olive"
      band={<Band kicker="Asteraceae · Example page" title="Common dandelion" meta={<i>Taraxacum officinale</i>} actions={<IconAction name="calendar" label="Jump to season" href="#season" />} />}
    >
      <ListGroup title="Plate" count={`${NOTES.length} notes`}>
        <div id="plate">
          <AnnotatedFigure
            id="dandelion"
            title="Common dandelion, whole plant"
            desc="A dandelion drawn side-on: a yellow head of many strap-shaped florets on a single bare stalk, a ring of green bracts under the head with the outer ones bent back, a rosette of deeply lobed leaves at ground level, a deep taproot below, and one ripe seed with a parachute of white hairs to the right."
            viewBox="0 0 360 440"
            notes={NOTES}
            open="bracts"
          >
            <PlateArt />
          </AnnotatedFigure>
        </div>
      </ListGroup>

      <ListGroup title="Season" count="northern temperate">
        <div id="season">
          <RangeStrip label="When each part is at its best" ticks={MONTHS} names={MONTH_NAMES} rows={SEASON} now={now} />
        </div>
      </ListGroup>

      <ListGroup title="Look-alikes" count={LOOKALIKES.length}>
        <div id="lookalikes">
          <List>
            {LOOKALIKES.map((l) => (
              <ListRow title={l.name} meta={<i>{l.latin}</i>} aside={l.stem} />
            ))}
          </List>
        </div>
      </ListGroup>

      <ActionBar label="Sections">
        <BarAction name="search" label="Plate" href="#plate" />
        <BarAction name="calendar" label="Season" href="#season" />
        <BarAction name="list" label="Look-alikes" href="#lookalikes" />
      </ActionBar>
    </Shell>,
  );
});

Bun.serve({ port: Number(process.env.PORT ?? 3100), fetch: app.fetch });
console.log(`field-guide example on http://localhost:${process.env.PORT ?? 3100}`);
