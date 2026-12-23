export interface Message {
  text: string;
  undo?: () => void;
}

/** The live region. It stays mounted so a screen reader hears new messages. */
export const Toast = ({ msg }: { msg: Message | null }) => (
  <div class="toast" role="status">
    {msg && (
      <>
        {msg.text}
        {msg.undo && (
          <button type="button" onClick={msg.undo}>
            Undo
          </button>
        )}
      </>
    )}
  </div>
);
