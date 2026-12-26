import {createContext} from "react";

// Coordinates relative to the page image. Only the detail grid and an open
// touch menu need to follow every scroll event within the same page.
export const PageViewport=createContext({x:0,y:0,visibleWidth:0,visibleHeight:0});
