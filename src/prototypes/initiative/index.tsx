import { useState } from 'react';
import {
  addNotification, Badge, Button, ModalDFConfirmation, NotificationsProvider, PageTitle, Widget,
} from '@daisforge/ui';
import { IconTrashOutline } from '@daisforge/ui/icons';
import { ActionBotPanel, ActionBotPanelPage, actionPanelNotificationMargin, SectionCard } from '../../recipes/blocks';
import { InitiativeFields } from '../../recipes/registry/InitiativeFields';
import { initialRows, readDraft, statusViews, type InitiativeDraft } from '../../recipes/registry/initiatives';
import { Variant } from '../../review/Variant';
import { useDemoState } from '../../review/phoneState';

export const meta = {
  title: 'Карточка инициативы',
  description: 'Измените сведения, сохраните черновик и отправьте инициативу на согласование.',
  category: 'Форма',
  order: 2,
};

export default function Prototype({ onBack }: { onBack?: () => void }) {
  const [row, setRow] = useDemoState('initiative.row', () => initialRows[0]);
  const [draft, setDraft] = useDemoState<InitiativeDraft | undefined>('initiative.draft', () => undefined);
  const [submitted, setSubmitted] = useDemoState('initiative.submitted', () => false);
  const [discarding, setDiscarding] = useState(false);
  const pending = row.status === 'На согласовании';

  const saved = {
    name: row.name, area: row.area, owner: row.owner,
    budget: { floatValue: row.budget, formattedValue: String(row.budget).replace('.', ',') },
  };

  function closeEditor() {
    setDraft(undefined);
    setSubmitted(false);
    setDiscarding(false);
  }

  function cancel() {
    if (draft && (draft.name !== row.name || draft.area !== row.area ||
      draft.owner !== row.owner || draft.budget?.floatValue !== row.budget)) {
      setDiscarding(true);
    } else closeEditor();
  }

  function save() {
    if (!draft) return;
    setSubmitted(true);
    const values = readDraft(draft);
    if (!values) return;
    setRow({ ...row, ...values, owner: draft.owner ?? row.owner });
    closeEditor();
    addNotification({ view: 'positive', title: 'Изменения сохранены' });
  }

  function toggleApproval() {
    setRow({ ...row, status: pending ? 'Черновик' : 'На согласовании' });
    addNotification({ view: 'positive', title: pending ? 'Инициатива отозвана с согласования' : 'Инициатива отправлена на согласование' });
  }

  return <NotificationsProvider placement="bottom-right" defaultNotificationArgs={{ style: { marginBottom: actionPanelNotificationMargin } }}>
    <ActionBotPanelPage>
      <PageTitle
        title={draft ? 'Редактирование инициативы' : `Инициатива ${row.id}`}
        showBackButton={!!draft || !!onBack} onBackClick={draft ? cancel : onBack}
        titleSlot={!draft && <Variant id="initiative.status" component="Badge"
          initial={{ appearance: 'transparent', view: statusViews[row.status] }}>
          {props => <Badge text={row.status} {...props} />}
        </Variant>} />
      <SectionCard role="region" aria-label="Основные сведения">
        <Widget>
          <Widget.Header title="Основные сведения" />
          <Widget.Content>
            {draft
              ? <InitiativeFields draft={draft} onChange={setDraft} submitted={submitted} />
              : <InitiativeFields draft={saved} readOnly />}
          </Widget.Content>
        </Widget>
        <ActionBotPanel>
          {draft ? <>
            <Button size="s" view="secondary" onClick={cancel}>Отменить</Button>
            <Variant id="initiative.save" component="Button" initial={{ view: 'accent' }}>
              {props => <Button size="s" {...props} onClick={save}>Сохранить</Button>}
            </Variant>
          </> : <>
            {!pending && <Variant id="initiative.edit" component="Button" initial={{ view: 'secondary' }}>
              {props => <Button size="s" {...props} onClick={() => setDraft(saved)}>Редактировать</Button>}
            </Variant>}
            <Button size="s" view={pending ? 'secondary' : 'accent'} onClick={toggleApproval}>
              {pending ? 'Отозвать с согласования' : 'Отправить на согласование'}
            </Button>
          </>}
        </ActionBotPanel>
      </SectionCard>
    </ActionBotPanelPage>
    <ModalDFConfirmation opened={discarding} onClose={() => setDiscarding(false)} view="negative" icon={<IconTrashOutline />}
      content={{
        header: 'Отменить изменения?', body: 'Несохранённые изменения будут потеряны',
        mainButton: { text: 'Отменить изменения', view: 'negative', onClick: closeEditor },
        secondaryButton: { text: 'Продолжить редактирование', onClick: () => setDiscarding(false) },
      }} />
  </NotificationsProvider>;
}
