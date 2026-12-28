// The covers of the demos have no links. These do, so a test can see which one was clicked.
import { covers } from '../../library/_shared/demoCovers.ts'

export const linkedCovers = covers.map(({ title, alt, src }) => ({ alt, src, href: `#${title.toLowerCase().replace(' ', '-')}` }))
