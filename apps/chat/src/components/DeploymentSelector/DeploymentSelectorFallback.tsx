import { DeploymentListSkeleton } from '@epam/ai-dial-chat-shared';
import { memo, type FC } from 'react';
import { useTranslation } from 'react-i18next';
import { BasicI18nKeys } from '../../constants/translation-keys';

interface Props {
  /** Additional classes merged over the skeleton's defaults. */
  className?: string;
}

/** Holds the picker popup open at its real width while the picker's chunk loads. */
const DeploymentSelectorFallback: FC<Props> = ({ className }) => {
  const { t } = useTranslation();

  return (
    <DeploymentListSkeleton
      loadingLabel={t(BasicI18nKeys.Loading)}
      className={className ?? 'min-w-[360px]'}
    />
  );
};

export default memo(DeploymentSelectorFallback);
