import type { DeploymentConfigurationSchema } from '@epam/ai-dial-chat-shared';
import {
  parseFormSchema,
  SchemaForm,
  type SchemaFormLabels,
} from '@epam/ai-dial-schema-form';
import { FC } from 'react';

export const SchemaFormWrapper: FC<{
  schema: DeploymentConfigurationSchema | undefined;
  onSubmitForm: (values: Record<string, unknown>, title?: string) => void;
  labels?: SchemaFormLabels;
  disabled?: boolean;
}> = ({ schema, onSubmitForm, labels, disabled }) => {
  const parsed = parseFormSchema(schema);
  if (!parsed) return null;
  return (
    <SchemaForm
      schema={parsed.schema as never}
      parsed={parsed}
      labels={labels}
      onSubmit={(values) => onSubmitForm(values, parsed.title)}
      disabled={disabled}
    />
  );
};
