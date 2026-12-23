// @vitest-environment happy-dom
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import Dialog from './Dialog';

let capturedSubmit: (() => void) | undefined;

vi.mock('tss-react/mui', () => {
    return { makeStyles: () => () => () => {
        return { classes: new Proxy({}, { get: (_, key) => String(key) }) };
    } };
});

vi.mock('react-i18next', () => {
    return { useTranslation: () => {
        return { t: (key: string) => key };
    } };
});

vi.mock('react-redux', () => {
    return { useDispatch: () => () => { /* no-op */ } };
});

vi.mock('../../../dialog/actions', () => {
    return { hideDialog: () => {
        return { type: 'HIDE_DIALOG' };
    } };
});

vi.mock('./BaseDialog', () => {
    return { default: ({ children, submit }: any) => {
        capturedSubmit = submit;

        return <div>{children}</div>;
    } };
});

vi.mock('./Button', () => {
    return { default: ({ id, labelKey, onClick }: any) => (
        <button
            id = { id }
            onClick = { onClick }
            type = 'button'>{labelKey}</button>
    ) };
});

vi.mock('./ClickableIcon', () => {
    return { default: () => null };
});

describe('Dialog', () => {
    let container: HTMLDivElement;
    let onSubmit: () => void;

    beforeEach(() => {
        (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
        capturedSubmit = undefined;
        onSubmit = vi.fn() as () => void;
        container = document.createElement('div');
        document.body.appendChild(container);
        act(() => {
            createRoot(container).render(
                <Dialog
                    onSubmit = { onSubmit }
                    titleKey = 'title' />
            );
        });
    });

    const ok = () => container.querySelector('#modal-dialog-ok-button') as HTMLButtonElement;
    const cancel = () => Array.from(container.querySelectorAll('button'))
        .find(b => b.textContent === 'dialog.Cancel') as HTMLButtonElement;

    it('submits once when the OK button is clicked', () => {
        const button = ok();

        button.focus();
        act(() => {
            button.click();
        });

        expect(onSubmit).toHaveBeenCalledTimes(1);
    });

    it('leaves Enter to the OK button itself, so a focused OK does not submit twice', () => {
        ok().focus();
        act(() => {
            capturedSubmit?.();
        });

        expect(onSubmit).not.toHaveBeenCalled();
    });

    it('does not submit on Enter while the Cancel button has the focus', () => {
        cancel().focus();
        act(() => {
            capturedSubmit?.();
        });

        expect(onSubmit).not.toHaveBeenCalled();
    });

    it('submits on Enter when the focus is on something that ignores it', () => {
        const input = document.createElement('input');

        container.appendChild(input);
        input.focus();
        act(() => {
            capturedSubmit?.();
        });

        expect(onSubmit).toHaveBeenCalledTimes(1);
    });
});
