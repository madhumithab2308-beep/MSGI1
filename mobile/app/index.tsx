import React from 'react';
import { LoadingState, ScreenContainer } from '../src/components/ui';

export default function IndexScreen() {
  return (
    <ScreenContainer>
      <LoadingState label="Initializing MSGI One..." />
    </ScreenContainer>
  );
}
