/** Cards that belong to the home page itself and have no page of their own. They come first, in this order, and can be taken off and added again. */
import type { HomeCard } from '../../core/registry';
import { briefingCard } from '../../briefing';
import { playerCard } from '../../player';
import { weatherCard } from '../../weather';

export const builtIn: HomeCard[] = [weatherCard, briefingCard, playerCard];
