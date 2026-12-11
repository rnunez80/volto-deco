import React, { useContext } from 'react';

export interface DecoRootController {
  getRootFormData: () => any;
  onChangeRootFormData: (nextFormData: any) => void;
  onSelectRootBlock: (
    id: string | null,
    isMultipleSelection?: boolean,
    event?: any,
  ) => void;
}

export interface DecoFormContextValue extends DecoRootController {
  parentContainerId: string;
  parentContainerType: string;
  ancestorIds: string[];
  isInsideRowColumn: boolean;
  selectAncestorChain: () => void;
}

export const DecoFormContext = React.createContext<DecoFormContextValue | null>(
  null,
);

export const useDecoFormContext = (): DecoFormContextValue | null =>
  useContext(DecoFormContext);
