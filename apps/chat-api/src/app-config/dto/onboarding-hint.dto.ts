import { ApiProperty } from '@nestjs/swagger';
import { OnboardingHintPage } from '../types/onboarding-hint-page';
import { OnboardingHintTarget } from '../types/onboarding-hint-target';

export class OnboardingHintDto {
  @ApiProperty({
    description:
      'Stable identifier of the hint. The client remembers which ids a user has seen, so changing an id shows that hint again. Letters, digits, ".", "_" and "-", at most 64 characters; duplicates after the first are dropped server-side.',
    example: 'new-chat',
  })
  id!: string;

  @ApiProperty({
    description:
      'The UI element the hint points at: a built-in anchor (an OnboardingHintTarget value) or an extra target the deployment accepts through ONBOARDING_HINT_EXTRA_TARGETS. A hint whose target is in neither list is dropped server-side. The client resolves the target and skips the hint while that element is not on screen; a client that cannot resolve a target never shows its hint.',
    type: String,
    example: OnboardingHintTarget.NewChat,
  })
  target!: string;

  @ApiProperty({
    description:
      'Hint heading. Plain text; never interpreted as markup. Entries without one are dropped server-side.',
    example: 'Start a new conversation',
  })
  title!: string;

  @ApiProperty({
    description:
      'Supporting copy under the heading. Plain text; never interpreted as markup. Null when unset or blank.',
    example: 'Each chat keeps its own history and model.',
    nullable: true,
    type: String,
  })
  description!: string | null;

  @ApiProperty({
    description:
      'Pages the hint is shown on. Empty when unset: the hint is then shown on the home page (new chat and conversations) only. Unknown names are dropped server-side.',
    enum: OnboardingHintPage,
    enumName: 'OnboardingHintPage',
    isArray: true,
    example: [OnboardingHintPage.Catalog],
  })
  pages!: OnboardingHintPage[];
}
