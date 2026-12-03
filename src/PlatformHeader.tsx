import { Avatar, Button, IconButton, PageLayout } from '@daisforge/ui';
import { IconAppsOutline, IconBellOutline, IconCalendarOutline, IconHelpCircleOutline, IconMessageChatOutline, IconChatOutline, IconChatHumanOutline } from '@daisforge/ui/icons';
import { useState } from 'react';

const sections = {
  'Сервисы': 'Рабочее пространство DAIS',
  'База знаний': 'Здесь появятся материалы рабочего пространства.',
  'Мои задачи': 'У вас пока нет задач.',
  'Календарь': 'На сегодня нет запланированных событий.',
  'AI-чат': 'Демонстрационный чат рабочего пространства.',
  'Обсуждения': 'Открытых обсуждений пока нет.',
  'Сообщения': 'Здесь появятся ваши диалоги.',
  'Помощь': 'Выберите раздел или откройте нужную запись на странице.',
  'Уведомления': 'Новых уведомлений нет.',
};

export function PlatformHeader() {
  const [section, setSection] = useState<keyof typeof sections>();
  function toggle(value: keyof typeof sections) {
    setSection(current => current === value ? undefined : value);
  }
  return <header className="platform-header" onKeyDown={event => {
    if (event.key === 'Escape') setSection(undefined);
  }} onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) setSection(undefined);
  }}>
    <PageLayout paddingTop={0} paddingBottom={0} minHeight={0}>
      <div className="platform-bar">
        <div className="platform-group"><strong className="platform-brand"><i />DAIS</strong>
          <IconButton view="secondary" size="s" aria-label="Сервисы" onClick={() => toggle('Сервисы')}><IconAppsOutline size="s" /></IconButton>
        </div>
        <div className="platform-group platform-center">
          <Button view="secondary" size="s" text="База знаний" onClick={() => toggle('База знаний')} />
          <Button view="secondary" size="s" text="Мои задачи" onClick={() => toggle('Мои задачи')} />
          <IconButton view="secondary" size="s" aria-label="Календарь" onClick={() => toggle('Календарь')}><IconCalendarOutline size="s" /></IconButton>
        </div>
        <div className="platform-group platform-end">
          <Button className="platform-extra ai-chat" view="secondary" size="s" text="AI-чат" contentLeft={<IconChatHumanOutline size="s" />} onClick={() => toggle('AI-чат')} />
          <IconButton className="platform-extra" view="secondary" size="s" aria-label="Сообщения" onClick={() => toggle('Сообщения')}><IconMessageChatOutline size="s" /></IconButton>
          <IconButton className="platform-extra" view="secondary" size="s" aria-label="Помощь" onClick={() => toggle('Помощь')}><IconHelpCircleOutline size="s" /></IconButton>
          <IconButton className="platform-extra" view="secondary" size="s" aria-label="Обсуждения" onClick={() => toggle('Обсуждения')}><IconChatOutline size="s" /></IconButton>
          <IconButton className="platform-bell" view="secondary" size="s" aria-label="Уведомления" onClick={() => toggle('Уведомления')}><IconBellOutline size="s" /></IconButton>
          <Avatar size="m" name="Демо Профиль" />
        </div>
      </div>
    </PageLayout>
    {section && <aside className="platform-detail" role="status"><strong>{section}</strong>{sections[section]}</aside>}
  </header>;
}
