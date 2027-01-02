/** Cards that belong to the home page itself and have no page of their own. They come first, in this order, and can be taken off and added again. */
import type { HomeCard } from '../../core/registry';
import { briefingCard } from '../../briefing';
import { playerCard } from '../../player';
import { weatherCard } from '../../weather';

import { SortCard } from '../../capture/Pile';
import { nextCard, runCard } from './Quick';

export const sortCard: HomeCard = { id: 'sort', title: 'Thoughts to sort', icon: 'lightbulb', component: SortCard };
export const builtIn: HomeCard[] = [nextCard, sortCard, runCard, weatherCard, briefingCard, playerCard];
