apex.jQuery( apex.gPageContext$ ).on( "apexreadyend", function( e ) {
    apex.jQuery('.s-g-container').each(function(){
        kanban.initialize('#'+this.id,this.getAttribute('dropitemajax'),this.getAttribute('dropgroupajax'))
    });
} ); 


var kanban = (function ($) {

    /* Compare attribute values instead of building a selector, so that keys may contain any character */
    function byAttr($elements, name, value) {
        return $elements.filter(function () {
            return value != null && this.getAttribute(name) === String(value);
        });
    }

    return {
        initialize: function ( parentID,dropitemajax,dropgroupajax) {
            
            var drakeItems = null;
            var drakeGroups = null;
            var scrollItems = null;
            var scrollGroups = null;
            var lastItemsData = [];
            var lastGroupsData = [];
            var parent = $( parentID);

            if (!parent.length || parent.data('kanbanInitialized')){
                return; 
            } 
            parent.data('kanbanInitialized', true);

            /* The view may be empty at first and its model can change over time, so it is never stored */
            function getModel(){
                var $view = parent.find('.kb-group-container').parent();
                return $view.length && $view.tableModelView('instance') ? $view.tableModelView('getModel') : null;
            }

            function columnHeader(colId){
                return byAttr(parent.find('[parentheaderid]'), 'parentheaderid', colId);
            }

            function findCard(cardId){
                return byAttr(parent.find('.kb-items').not('.gu-mirror'), 'data-id', cardId);
            }

            function findColumn(colId, groupId){
                var $group = byAttr(parent.find('.reportgroup'), 'data-group-id', groupId);
                return byAttr(($group.length ? $group : parent).find('.kb-item-container'), 'datastatus', colId);
            }

            function relocate(){
                var model = getModel();
                parent.find('[relocationneed]').each(function(){
                    var $itemContainer = $(this);
                    
                    var colId = $itemContainer.attr('datastatus'); 
                    var dataid = $itemContainer.attr('data-id'); 
                    
                    if(colId){
                        var $targetRegion = findColumn(colId, model?.getRecordValue(dataid,'APEX$CONTROL_BREAK_VALUE'));
                        
                        if($targetRegion.length){
                            $targetRegion.first().append($itemContainer);

                            var $header = columnHeader(colId);
                            var cardicon = $header.attr('card-icon');
                            var cardcolor = $header.attr('card-icon-color');

                            var $icon = $(this).find('.card-header > i');

                            if (!$icon.hasClass('specific_icon')) {
                                $icon.addClass(cardicon);
                            }
                            
                            var $cardHeader = $(this).find('.card-header');

                            if (!$cardHeader.hasClass('specific_color')) {
                                $cardHeader.css('background', cardcolor);
                            }
                            
                            $itemContainer.removeAttr('relocationneed')
                            $itemContainer.css('display', '');
                        }
                    }
                    
                });
                
            }

            relocate();
            
            addDragulaToItems();
            addDragulaToGroups();

            /* Delegated on the component container: bound once, still valid after a refresh or a page change */
            parent.on('click', '.kb-collapsable', function() {
                toggleGroup($(this).parent(), true);
            });
            /*
            On mobile this prevents the default page scrolling while dragging an item.
            https://github.com/bevacqua/dragula/issues/487
            */
            parent.on('touchmove', '.kb-items, .kb-group-region > .kb-card', function(event) {
                event.preventDefault();
            });

            parent.on( "tablemodelviewpagechange", function( event, data ) {
                relocate();
                [drakeItems, drakeGroups, scrollItems, scrollGroups].forEach(function(instance) {
                    if (instance) {
                        instance.destroy();
                    }
                });
                addDragulaToItems();
                addDragulaToGroups();
                
            } );

            function addDragulaToItems() {

                var sourceItemIndex = 0;
                var sourceItemSibling = null;
                drakeItems = dragula($(parent.find('.kb-item-container')).toArray(), {
                    direction: 'vertical',
                    revertOnSpill: true, 
                    accepts: function (el, target, source, sibling) {
                        return true;
                    },
                    mirrorContainer: parent[0]
                });
                lastItemsData = [];
                $(parent).find('.kb-items').each(function() {
                    var dataId = $(this).attr('data-id');
                    var status = $(this).attr('datastatus');
                    var groupid = $(this).closest('.reportgroup').attr('data-group-id');
                    // If id not exist in lastItemsData then add
                    if (dataId && !lastItemsData?.some(item => item.id === dataId)) {
                        lastItemsData.push({
                            "id": dataId,
                            "status": status,
                            "groupid":groupid
                        });
                    }
                });
                

                var containers = Array.from(parent[0].querySelectorAll('.kb-item-container'));
                scrollItems = autoScroll(
                    [window].concat(containers),
                    {
                        maxSpeed: 15,
                        margin: 150,
                        pixels: 7,
                        scrollWhenOutside: true,
                        autoScroll: function(){
                            return this.down && drakeItems.dragging;
                        }
                    }
                );

                drakeItems.on("drag", function (el, source) {
                    var _el = $(el);
                    var _source = $(source);

                    sourceItemIndex = _el.index();
                    var next = _el.next();
                    sourceItemSibling = next.length > 0 ? next : null;

                    var dragData = {
                        "itemId": _el.attr("data-id"),
                        "sourceGroupId": _source.closest('.kb-row').attr("data-group-id"),
                        "sourceColumnId": _source.attr("datastatus"),
                        "sourceItemIndex": sourceItemIndex
                    };

                    var cardData = lastItemsData.filter(function(e) {
                        
                        return e.id == _el.attr("data-id")
                    });

                    if(cardData.length == 0){
                        parent.trigger('kanbanmanualalterationdetected', [dragData]);
                        return;
                    }

                    parent.trigger('kanbandrag', [dragData]);
                });
                drakeItems.on("drop", function (el, target, source, sibling) {
                    var _el = $(el);
                    var _target = $(target);
                    var _source = $(source);

                    var dropData = {
                        "itemId": _el.attr("data-id"),
                        "sourceGroupId": _source.closest('.kb-row').attr("data-group-id"),
                        "sourceColumnId": _source.attr("datastatus"),
                        "sourceItemIndex": sourceItemIndex,
                        "targetGroupId": _target.closest('.kb-row').attr("data-group-id"),
                        "targetColumnId": _target.attr("datastatus"),
                        "targetItemIndex": _el.index()
                    };

                    var cardData = lastItemsData.filter(function(e) {
                        
                        return e.id == _el.attr("data-id")
                    });

                    if(cardData.length == 0){
                        parent.trigger('kanbanmanualalterationdetected', [dropData]);
                        return;
                    }
                    
                    /* console.log("moved item " +
                        dropData.itemId + " from " +
                        dropData.sourceGroupId + "/" +
                        dropData.sourceColumnId + "/" + 
                        dropData.sourceItemIndex + " to " +
                        dropData.targetGroupId + "/" +
                        dropData.targetColumnId + "/" + 
                        dropData.targetItemIndex
                    ); */
                    /* Captured per drop: another card may be dragged before this call returns */
                    var nextItemId = sourceItemSibling ? sourceItemSibling.attr('data-id') : null;
                    
                    function rollback(sqlcode) {
                        /* The card may have been rendered again since the drop, or be on another page now */
                        var $card = findCard(dropData.itemId);
                        updateCardHeader($card.length ? $card : _el, dropData, true);
                        /* Updating the model makes APEX replace the card element: search it again */
                        $card = findCard(dropData.itemId);
                        if ($card.length) {
                            restorePosition($card, findColumn(dropData.sourceColumnId, dropData.sourceGroupId), findCard(nextItemId));
                        }
                        dropData.sqlcode = sqlcode;
                        parent.trigger('kanbandroperror', [dropData]);
                    }

                    updateCardHeader(_el, dropData);

                    if(dropitemajax){
                        apex.server.process(dropitemajax, 
                            {
                                x01: dropData.itemId,
                                x02: dropData.sourceGroupId,
                                x03: dropData.sourceColumnId,
                                x04: dropData.sourceItemIndex,
                                x05: dropData.targetGroupId,
                                x06: dropData.targetColumnId,
                                x07: dropData.targetItemIndex
                            }, {
                                success: function (d) {
                                    if(d?.success){
                                        parent.trigger('kanbanafterdrop', [dropData]);
                                    }
                                    else{
                                        rollback(d?.sqlcode);
                                    }
                                },
                                error: function () {
                                    rollback();
                                },
                                dataType: "json"
                            });
                    }

                    parent.trigger('kanbandrop', [dropData]);
                });
            }

            /* Put an element back before its former next sibling, or last when that sibling is gone */
            function restorePosition($element, $container, $next) {
                if ($next && $next.length && $container.length && $next.parent().is($container)) {
                    $element.insertBefore($next);
                } else {
                    $container.first().append($element);
                }
            }

            /* Keep the moved card in the model, for when the page is rendered from it again */
            function updateModel(_card, cardid, groupid) {
                var model = getModel();
                if (!model) {
                    return;
                }
                var wasEditable = model.getOption('editable');
                var wasTracking = model.getOption('trackChanges');

                /* The stored copy must be placed again by relocate() */
                _card.attr('relocationneed','')
                var modelnewvalue = _card[0].outerHTML;

                try {
                    /* The move is saved by the Ajax process: it must not count as an unsaved change,
                       nor discard the changes of a model that APEX itself made editable */
                    model.setOption('editable',true)
                    model.setOption('trackChanges',false)
                    model.setRecordValue(cardid,'APEX$ROW_CONTENT',modelnewvalue);
                    if (groupid !== undefined) {
                        model.setRecordValue(cardid,'APEX$CONTROL_BREAK_VALUE',groupid);
                    }
                } catch (e) {
                    /* The move must still be sent to the server */
                    apex.debug.warn('Kanban: model not updated for card ' + cardid, e);
                } finally {
                    model.setOption('trackChanges',wasTracking)
                    model.setOption('editable',wasEditable)
                    if (!wasEditable) {
                        model.clearChanges()
                    }
                }
                /* The view replaces the card element when its content changes in the model */
                _card.add(findCard(cardid)).removeAttr('relocationneed');
            }

            function updateCardHeader(_card,dropData,err) {
                
                var new_groupid = dropData.targetGroupId;
                var sourceGroupId = dropData.sourceGroupId;
                var cardid =  dropData.itemId;

                var groupid
                var new_status;

                if (err){
                    new_status = dropData.sourceColumnId;
                    groupid = dropData.sourceGroupId;
                } else{
                    groupid = dropData.targetGroupId;
                    new_status = dropData.targetColumnId;
                }

                var $header = columnHeader(new_status);
                var cardicon = $header.attr('card-icon');
                var cardcolor = $header.attr('card-icon-color');
                var $cardHeader = _card.find('.card-header');
                var $iconElement = $cardHeader.find('i');

                _card.attr('datastatus', new_status);

                if (!$iconElement.hasClass('specific_icon')) {
                    $iconElement.attr('class', '');
                    $iconElement.addClass('fa ' + cardicon);
                }

                if (!$cardHeader.hasClass('specific_color')) {
                    $cardHeader.css('background', cardcolor);
                }
                
                _card.removeClass('gu-transit');
                
                updateModel(_card, cardid, sourceGroupId != new_groupid ? groupid : undefined);
                
                lastItemsData.forEach(function(e) {
                    if (e.id == cardid) {
                        e.status = new_status; 
                        e.groupid = groupid;
                    }
                });
                
                
            }


            function addDragulaToGroups() {

                var sourceItemIndex = 0;
                var sourceItemSibling = null;

                drakeGroups = dragula($(parent.find('.kb-group-container')).toArray(), {
                    direction: 'vertical',
                    revertOnSpill: true, 
                    mirrorContainer: parent[0],
                    moves: function (el, container, handle) {
                        var groupcard = $(handle).closest('.kb-group-card');
                        return groupcard.length > 0;
                    }
                });
                lastGroupsData = [];
                $(parent).find('.reportgroup').each(function() {
                    var groupid = $(this).attr('data-group-id');
                    // If id not exist in lastItemsData then add
                    if (groupid && !lastGroupsData?.some(group => group.groupid === groupid)) {
                        lastGroupsData.push({
                            "groupid":groupid
                        });
                    }
                });
                var containers = Array.from(parent[0].querySelectorAll('.kb-group-container'));
                scrollGroups = autoScroll(
                    [window].concat(containers),
                    {
                        maxSpeed: 15,
                        margin: 150,
                        pixels: 7,
                        scrollWhenOutside: true,
                        autoScroll: function(){
                            return this.down && drakeGroups.dragging;
                        }
                    }
                );
                drakeGroups.on("drag", function (el, source) {
                    var _el = $(el);
                    sourceItemIndex = _el.index();
                    var next = _el.next();
                    sourceItemSibling = next.length > 0 ? next : null;

                    var dragData = {
                        "groupId": _el.attr("data-group-id"),
                        "sourceGroupIndex": sourceItemIndex
                    };

                    var groupData = lastGroupsData.filter(function(e) {
                        
                        return e.groupid == dragData.groupId
                    });

                    if(groupData.length == 0){
                        parent.trigger('kanbanmanualalterationdetected', [dragData]);
                        return;
                    }
                    /*
                    console.log("drag group " +
                        dragData.groupId + " from " +
                        dragData.sourceGroupIndex
                    );
                    */

                    parent.trigger('kanbandraggroup', [dragData]);
                });
                drakeGroups.on("drop", function (el, target, source, sibling) {
                    var _el = $(el);
                    var _target = $(target);
                    var _source = $(source);

                    var dropData = {
                        "groupId": _el.attr("data-group-id"),
                        "sourceGroupIndex": sourceItemIndex,
                        "targetGroupIndex": _el.index()
                    };

                    var groupData = lastGroupsData.filter(function(e) {
                        
                        return e.groupid == dropData.groupId
                    });

                    if(groupData.length == 0){
                        parent.trigger('kanbanmanualalterationdetected', [dropData]);
                        return;
                    }

                    /*
                    console.log("moved group " +
                        dropData.groupId + " from " +
                        dropData.sourceGroupIndex + " to " +
                        dropData.targetGroupIndex
                    );
                    */
                    var nextGroup = sourceItemSibling;

                    function rollback(sqlcode) {
                        restorePosition(_el, _source, nextGroup);
                        dropData.sqlcode = sqlcode;
                        parent.trigger('kanbandropgrouperror', [dropData]);
                    }

                    if(dropgroupajax){
                        apex.server.process(dropgroupajax, 
                            {
                                x01: dropData.groupId,
                                x02: dropData.sourceGroupIndex,
                                x03: dropData.targetGroupIndex
                            }, {
                                success: function (d) {
                                    if(d?.success){
                                        parent.trigger('kanbanafterdropgroup', [dropData]);
                                    }
                                    else{
                                        rollback(d?.sqlcode);
                                    }
                                },
                                error: function () {
                                    rollback();
                                },
                                dataType: "json"
                            });
                    }

                    parent.trigger('kanbandropgroup', [dropData]);
                });
            }

            
            
            /* parent.find(".kb-group-card > .kb-collapsable").click(function () {
                console.log(this)
                toggleGroup(this, true);
            }); */
            
            function toggleGroup(groupRow, triggerEvent) {
                groupRow.find(".kb-collapsable").toggle();
                groupRow.find(".card-footer").toggle();
                groupRow.parent().parent().find(".kb-item-region").toggle();
                var group = groupRow.parent();
                group.toggleClass("kb-collapsed");

                if (triggerEvent) {
                    var collapsedData = {
                        "groupId": groupRow.attr("data-group-id"),
                        "collapsed": group.hasClass("kb-collapsed")
                    };
                    parent.trigger('kanbangroupcollapsed', [collapsedData]);
                }
            }
        }
    }
})(apex.jQuery);